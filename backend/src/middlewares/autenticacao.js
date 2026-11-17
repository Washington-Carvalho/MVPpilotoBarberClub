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

// Valida as configurações de autenticação antes de subir o servidor (chamada no server.js)
export function validarConfiguracaoAutenticacao() {
  if (!segredo || segredo.trim().length < 8) {
    throw new Error('AUTH_SECRET inválido ou muito curto.');
  }
}

// Gera uma assinatura HMAC-SHA256 em base64url para garantir que o token não foi adulterado
function assinar(valor) {
  return crypto.createHmac('sha256', segredo).update(valor).digest('base64url');
}

// Transforma a senha em texto puro em um hash hexadecimal seguro antes de gravar/comparar no banco
function hashSenha(senha) {
  return crypto.createHmac('sha256', segredo).update(String(senha)).digest('hex');
}

// Monta o regex que encontra o telefone no banco com ou sem máscara (ex: (11) 99999-9999 ou 11999999999)
function criarRegexTelefone(digitos) {
  return new RegExp('^\\D*' + digitos.split('').join('\\D*') + '\\D*$');
}

// Monta o token de sessão contendo os dados do usuário e tempo de expiração (8 horas = 28.800.000 ms)
function gerarToken(u) {
  const payload = Buffer.from(JSON.stringify({
    nome: u.nome,
    email: u.email,
    perfil: u.perfil,
    exp: Date.now() + 28800000
  })).toString('base64url');

  return `${payload}.${assinar(payload)}`;
}

// Controller responsável por cadastrar novos clientes no MongoDB (POST /api/auth/registrar)
export async function registrar(req, res, next) {
  try {
    const nome = String(req.body?.nome || '').trim();
    const email = String(req.body?.email || '').toLowerCase().trim();
    const telefone = String(req.body?.telefone || '').trim();
    const senha = String(req.body?.senha || '');

    if (!nome || !email || !telefone || !senha) {
      return res.status(400).json({ mensagem: 'Preencha nome, e-mail, telefone e senha.' });
    }

    const digitosTelefone = telefone.replace(/\D/g, '');
    if (digitosTelefone.length < 10) {
      return res.status(400).json({ mensagem: 'Informe um telefone válido com DDD.' });
    }

    const existenteEmail = await Cliente.findOne({ email });
    if (existenteEmail) {
      return res.status(409).json({ mensagem: 'Este e-mail já está cadastrado.' });
    }

    const existenteTelefone = await Cliente.findOne({ telefone: criarRegexTelefone(digitosTelefone) });
    if (existenteTelefone) {
      return res.status(409).json({ mensagem: 'Este telefone já está cadastrado.' });
    }

    const cliente = await Cliente.create({
      nome,
      email,
      telefone,
      senha: hashSenha(senha),
      ativo: true
    });

    const u = { nome: cliente.nome, email: cliente.email, perfil: 'cliente' };
    res.status(201).json({ token: gerarToken(u), usuario: u });
  } catch (e) {
    next(e);
  }
}

// Controller responsável por validar o acesso ao sistema por e-mail ou telefone (POST /api/auth/login)
export async function login(req, res, next) {
  try {
    const identificador = String(req.body?.identificador || req.body?.email || '').trim();
    const senha = String(req.body?.senha || '');

    if (!identificador || !senha) {
      return res.status(400).json({ mensagem: 'Informe seu e-mail ou telefone e a senha.' });
    }

    const ehEmail = identificador.includes('@');
    const emailNormalizado = ehEmail ? identificador.toLowerCase() : null;
    const digitosTelefone = !ehEmail ? identificador.replace(/\D/g, '') : null;

    if (!ehEmail && (!digitosTelefone || digitosTelefone.length < 10)) {
      return res.status(400).json({ mensagem: 'Informe um e-mail válido ou telefone com DDD.' });
    }

    // ETAPA 1: Verifica se as credenciais pertencem aos usuários fixos do .env (por e-mail ou telefone do cliente de teste)
    let u = usuarios.find(x => {
      if (x.senha !== senha) return false;
      if (ehEmail) return x.email === emailNormalizado;
      if (x.perfil === 'cliente') {
        const telClienteEnv = (process.env.CLIENTE_PHONE || '').replace(/\D/g, '');
        return telClienteEnv.length >= 10 && telClienteEnv === digitosTelefone;
      }
      return false;
    });

    if (u) {
      if (u.perfil === 'cliente') {
        await Cliente.findOneAndUpdate(
          { email: u.email },
          { $setOnInsert: { nome: u.nome, telefone: process.env.CLIENTE_PHONE || '(00) 00000-0000', email: u.email, ativo: true } },
          { upsert: true }
        );
      }
      if (u.perfil === 'barbeiro' && !(await profissionalDaSessao(u))) {
        return res.status(403).json({ mensagem: 'Seu perfil profissional precisa estar vinculado a uma barbearia ativa. Procure o gestor.' });
      }
      return res.json({ token: gerarToken(u), usuario: { nome: u.nome, email: u.email, perfil: u.perfil } });
    }

    // ETAPA 2: Se não está no .env, busca o cliente cadastrado no MongoDB por e-mail OU telefone
    const filtroCliente = ehEmail
      ? { email: emailNormalizado, ativo: true }
      : { telefone: criarRegexTelefone(digitosTelefone), ativo: true };

    const clienteDb = await Cliente.findOne(filtroCliente).select('+senha');

    if (clienteDb && clienteDb.senha && clienteDb.senha === hashSenha(senha)) {
      const usuarioCliente = { nome: clienteDb.nome, email: clienteDb.email, perfil: 'cliente' };
      return res.json({ token: gerarToken(usuarioCliente), usuario: usuarioCliente });
    }

    return res.status(401).json({ mensagem: 'E-mail, telefone ou senha incorretos.' });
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
    if (!assinatura || assinatura !== assinar(payload)) throw new Error();

    const usuario = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (usuario.exp < Date.now()) throw new Error();

    req.usuario = usuario;
    next();
  } catch {
    return res.status(401).json({ mensagem: 'Sua sessão expirou. Faça login novamente.' });
  }
}

// Middleware de autorização por cargo/perfil
export function permitir(...perfis) {
  return (req, res, next) => perfis.includes(req.usuario?.perfil)
    ? next()
    : res.status(403).json({ mensagem: 'Seu perfil não possui permissão para esta ação.' });
}