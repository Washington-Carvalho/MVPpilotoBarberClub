import crypto from 'node:crypto';
import { Cliente } from '../models/Cliente.js';
import { profissionalDaSessao } from '../services/autorizacaoUnidade.js';

// Chave secreta usada para assinar tokens e criptografar senhas (puxa do .env ou usa padrão local)
const segredo = process.env.AUTH_SECRET || 'barberclub-dev-secret-change-me';

// Lista de usuários administrativos e de teste configurados via variáveis de ambiente (.env)
const usuarios = [
    { email: process.env.ADMIN_EMAIL || 'admin@barberclub.com', senha: process.env.ADMIN_PASSWORD || 'admin123', nome: 'Administrador', perfil: 'admin' },
    { email: process.env.RECEPCAO_EMAIL || 'recepcao@barberclub.com', senha: process.env.RECEPCAO_PASSWORD || 'recepcao123', nome: 'Recepção', perfil: 'recepcao' },
    { email: process.env.BARBEIRO_EMAIL || 'barbeiro@barberclub.com', senha: process.env.BARBEIRO_PASSWORD || 'barbeiro123', nome: 'Barbeiro', perfil: 'barbeiro' },
    { email: process.env.CLIENTE_EMAIL || 'cliente@barberclub.com', senha: process.env.CLIENTE_PASSWORD || 'cliente123', nome: 'Cliente', perfil: 'cliente' }
];

// Gera uma assinatura HMAC-SHA256 em base64url para garantir que o token não foi adulterado
function assinar(valor) {
    return crypto.createHmac('sha256', segredo).update(valor).digest('base64url');
}

// Transforma a senha em texto puro em um hash hexadecimal seguro antes de gravar/comparar no banco
function hashSenha(senha) {
    return crypto.createHmac('sha256', segredo).update(String(senha)).digest('hex');
}

// Monta o token de sessão contendo os dados do usuário e tempo de expiração (8 horas = 28.800.000 ms)
function gerarToken(u) {
    const payload = Buffer.from(JSON.stringify({
        nome: u.nome,
        email: u.email,
        perfil: u.perfil,
        exp: Date.now() + 28800000
    })).toString('base64url');

    // Retorna no formato "dadosCodificados.assinatura"
    return `${payload}.${assinar(payload)}`;
}

// Controller responsável por cadastrar novos clientes no MongoDB (POST /api/auth/registrar)
export async function registrar(req, res, next) {
    try {
        // Extrai e limpa os dados enviados pelo formulário do frontend
        const nome = String(req.body?.nome || '').trim();
        const email = String(req.body?.email || '').toLowerCase().trim();
        const telefone = String(req.body?.telefone || '').trim();
        const senha = String(req.body?.senha || '');

        // Valida se todos os campos obrigatórios foram preenchidos
        if (!nome || !email || !telefone || !senha) {
            return res.status(400).json({ mensagem: 'Preencha nome, e-mail, telefone e senha.' });
        }

        // Impede duplicidade verificando se o e-mail já existe na coleção de clientes
        const existente = await Cliente.findOne({ email });
        if (existente) {
            return res.status(409).json({ mensagem: 'Este e-mail já está cadastrado.' });
        }

        // Cria o novo cliente no banco salvando a senha já criptografada (hash)
        const cliente = await Cliente.create({
            nome,
            email,
            telefone,
            senha: hashSenha(senha),
            ativo: true
        });

        // Já devolve o token de acesso para o cliente entrar logado logo após o cadastro
        const u = { nome: cliente.nome, email: cliente.email, perfil: 'cliente' };
        res.status(201).json({ token: gerarToken(u), usuario: u });
    } catch (e) {
        next(e);
    }
}

// Controller responsável por validar o acesso ao sistema (POST /api/auth/login)
export async function login(req, res, next) {
    try {
        const email = String(req.body?.email || '').toLowerCase().trim();
        const senha = String(req.body?.senha || '');

        // ETAPA 1: Verifica se as credenciais pertencem aos usuários fixos do .env (admin, recepção, barbeiro, etc.)
        let u = usuarios.find(x => x.email === email && x.senha === senha);

        if (u) {
            // Se for o cliente padrão do .env, garante que exista um registro correspondente na coleção 'clientes'
            if (u.perfil === 'cliente') {
                await Cliente.findOneAndUpdate(
                    { email },
                    { $setOnInsert: { nome: u.nome, telefone: process.env.CLIENTE_PHONE || '(00) 00000-0000', email, ativo: true } },
                    { upsert: true }
                );
            }
            // Se for barbeiro, verifica se ele está vinculado a alguma barbearia ativa no sistema
            if (u.perfil === 'barbeiro' && !(await profissionalDaSessao(u))) {
                return res.status(403).json({ mensagem: 'Seu perfil profissional precisa estar vinculado a uma barbearia ativa. Procure o gestor.' });
            }
            return res.json({ token: gerarToken(u), usuario: { nome: u.nome, email: u.email, perfil: u.perfil } });
        }

        // ETAPA 2: Se não está no .env, busca o cliente cadastrado no MongoDB
        // O '.select("+senha")' força o Mongoose a trazer o campo senha, que é oculto por padrão
        const clienteDb = await Cliente.findOne({ email, ativo: true }).select('+senha');

        // Compara o hash da senha digitada com o hash salvo no banco de dados
        if (clienteDb && clienteDb.senha && clienteDb.senha === hashSenha(senha)) {
            const usuarioCliente = { nome: clienteDb.nome, email: clienteDb.email, perfil: 'cliente' };
            return res.json({ token: gerarToken(usuarioCliente), usuario: usuarioCliente });
        }

        // Se falhar nas duas etapas, retorna erro 401 (Não autorizado)
        return res.status(401).json({ mensagem: 'E-mail ou senha incorretos.' });
    } catch (e) {
        next(e);
    }
}

// Middleware que protege rotas privadas verificando se o token enviado no Header é válido
export function autenticar(req, res, next) {
    const token = req.headers.authorization?.replace(/^Bearer\s+/, '');
    if (!token) return res.status(401).json({ mensagem: 'Faça login para continuar.' });

    try {
        const [payload, assinatura] = token.split('.');
        // Confere se a assinatura bate com o conteúdo do token
        if (!assinatura || assinatura !== assinar(payload)) throw new Error();

        // Decodifica os dados do usuário e checa se o prazo de validade (exp) não venceu
        const usuario = JSON.parse(Buffer.from(payload, 'base64url').toString());
        if (usuario.exp < Date.now()) throw new Error();

        // Injeta os dados do usuário autenticado na requisição para uso nos controllers
        req.usuario = usuario;
        next();
    } catch {
        return res.status(401).json({ mensagem: 'Sua sessão expirou. Faça login novamente.' });
    }
}

// Middleware de autorização por cargo/perfil (ex: permitir('admin', 'recepcao'))
export function permitir(...perfis) {
    return (req, res, next) => perfis.includes(req.usuario?.perfil)
        ? next()
        : res.status(403).json({ mensagem: 'Seu perfil não possui permissão para esta ação.' });
}