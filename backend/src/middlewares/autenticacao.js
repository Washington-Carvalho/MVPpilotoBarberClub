import crypto from 'node:crypto';
import { Cliente } from '../models/Cliente.js';
import { Barbeiro } from '../models/Barbeiro.js';
import { Barbearia } from '../models/Barbearia.js';
import { profissionalDaSessao } from '../services/autorizacaoUnidade.js';

const segredo = process.env.AUTH_SECRET || 'barberclub-dev-secret-change-me';

// Lê as credenciais do .env dinamicamente a cada tentativa de login
function obterUsuariosEnv() {
  return [
    {
      email: String(process.env.ADMIN_EMAIL || 'admin@barberclub.com').toLowerCase().trim(),
      senha: String(process.env.ADMIN_PASSWORD || 'admin123').trim(),
      nome: 'Administrador',
      perfil: 'admin'
    },
    {
      email: String(process.env.RECEPCAO_EMAIL || 'recepcao@barberclub.com').toLowerCase().trim(),
      senha: String(process.env.RECEPCAO_PASSWORD || 'recepcao123').trim(),
      nome: 'Recepção',
      perfil: 'recepcao'
    },
    {
      email: String(process.env.BARBEIRO_EMAIL || 'barbeiro@barberclub.com').toLowerCase().trim(),
      senha: String(process.env.BARBEIRO_PASSWORD || 'barbeiro123').trim(),
      nome: 'Barbeiro',
      perfil: 'barbeiro'
    },
    {
      email: String(process.env.CLIENTE_EMAIL || 'cliente@barberclub.com').toLowerCase().trim(),
      senha: String(process.env.CLIENTE_PASSWORD || 'cliente123').trim(),
      nome: 'Cliente',
      perfil: 'cliente'
    }
  ];
}

export function validarConfiguracaoAutenticacao() {
  if (!segredo || segredo.trim().length < 8) {
    throw new Error('AUTH_SECRET inválido ou muito curto.');
  }
}

function assinar(valor) {
  return crypto.createHmac('sha256', segredo).update(valor).digest('base64url');
}

function hashSenha(senha) {
  return crypto.createHmac('sha256', segredo).update(String(senha)).digest('hex');
}

function criarRegexTelefone(digitos) {
  const semDdi = digitos.startsWith('55') && digitos.length >= 12 ? digitos.slice(2) : digitos;
  return new RegExp('^(?:\\D*55)?\\D*' + semDdi.split('').join('\\D*') + '\\D*$');
}

function gerarToken(u) {
  const payload = Buffer.from(JSON.stringify({
    nome: u.nome,
    email: u.email,
    perfil: u.perfil,
    exp: Date.now() + 28800000
  })).toString('base64url');

  return `${payload}.${assinar(payload)}`;
}

// Lista barbearias ativas para o select da tela de cadastro de barbeiro (GET /api/auth/barbearias)
export async function listarBarbeariasPublicas(_req, res, next) {
  try {
    const barbearias = await Barbearia.find({ ativo: true }).select('_id nome cidade').sort({ nome: 1 });
    res.json(barbearias);
  } catch (e) {
    next(e);
  }
}

// Cadastra novos clientes OU barbeiros no MongoDB (POST /api/auth/registrar)
export async function registrar(req, res, next) {
  try {
    const perfil = req.body?.perfil === 'barbeiro' ? 'barbeiro' : 'cliente';
    const nome = String(req.body?.nome || '').trim();
    const email = String(req.body?.email || '').toLowerCase().trim();
    const telefone = String(req.body?.telefone || '').trim();
    const senha = String(req.body?.senha || '');
    const barbeariaId = String(req.body?.barbearia || '').trim();

    if (!nome || !email || !telefone || !senha) {
      return res.status(400).json({ mensagem: 'Preencha nome, e-mail, telefone e senha.' });
    }

    const digitosTelefone = telefone.replace(/\D/g, '');
    if (digitosTelefone.length < 10) {
      return res.status(400).json({ mensagem: 'Informe um telefone válido com DDD.' });
    }

    // Garante unicidade de e-mail e telefone entre clientes e barbeiros
    const [clienteEmail, barbeiroEmail] = await Promise.all([
      Cliente.findOne({ email }),
      Barbeiro.findOne({ email })
    ]);
    if (clienteEmail || barbeiroEmail) {
      return res.status(409).json({ mensagem: 'Este e-mail já está cadastrado.' });
    }

    const regexTel = criarRegexTelefone(digitosTelefone);
    const [clienteTel, barbeiroTel] = await Promise.all([
      Cliente.findOne({ telefone: regexTel }),
      Barbeiro.findOne({ telefone: regexTel })
    ]);
    if (clienteTel || barbeiroTel) {
      return res.status(409).json({ mensagem: 'Este telefone já está cadastrado.' });
    }

    if (perfil === 'barbeiro') {
      let unidade = barbeariaId
        ? await Barbearia.findOne({ _id: barbeariaId, ativo: true })
        : await Barbearia.findOne({ ativo: true });

      if (!unidade) {
        return res.status(400).json({ mensagem: 'Nenhuma barbearia ativa encontrada. Peça ao gestor para cadastrar uma unidade primeiro.' });
      }

      const barbeiro = await Barbeiro.create({
        nome,
        email,
        telefone,
        barbearia: unidade._id,
        senha: hashSenha(senha),
        ativo: true
      });

      const u = { nome: barbeiro.nome, email: barbeiro.email, perfil: 'barbeiro' };
      return res.status(201).json({ token: gerarToken(u), usuario: u });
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

// Valida o acesso ao sistema por e-mail ou telefone (POST /api/auth/login)
export async function login(req, res, next) {
  try {
    const identificador = String(req.body?.identificador || req.body?.email || '').trim();
    const senha = String(req.body?.senha || '').trim();

    if (!identificador || !senha) {
      return res.status(400).json({ mensagem: 'Informe seu e-mail ou telefone e a senha.' });
    }

    const ehEmail = identificador.includes('@');
    const emailNormalizado = ehEmail ? identificador.toLowerCase() : null;
    const digitosTelefone = !ehEmail ? identificador.replace(/\D/g, '') : null;

    if (!ehEmail && (!digitosTelefone || digitosTelefone.length < 10)) {
      return res.status(400).json({ mensagem: 'Informe um e-mail válido ou telefone com DDD.' });
    }

    // ETAPA 1: Usuários administrativos e de teste configurados no .env
    const usuariosEnv = obterUsuariosEnv();
    const u = usuariosEnv.find(x => {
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

    const filtroBusca = ehEmail
      ? { email: emailNormalizado, ativo: true }
      : { telefone: criarRegexTelefone(digitosTelefone), ativo: true };

    // ETAPA 2: Busca Barbeiro cadastrado no MongoDB
    const barbeiroDb = await Barbeiro.findOne(filtroBusca).select('+senha');
    if (barbeiroDb && barbeiroDb.senha && barbeiroDb.senha === hashSenha(senha)) {
      const usuarioBarbeiro = { nome: barbeiroDb.nome, email: barbeiroDb.email, perfil: 'barbeiro' };
      if (!(await profissionalDaSessao(usuarioBarbeiro))) {
        return res.status(403).json({ mensagem: 'Seu perfil profissional precisa estar vinculado a uma barbearia ativa.' });
      }
      return res.json({ token: gerarToken(usuarioBarbeiro), usuario: usuarioBarbeiro });
    }

    // ETAPA 3: Busca Cliente cadastrado no MongoDB
    const clienteDb = await Cliente.findOne(filtroBusca).select('+senha');
    if (clienteDb && clienteDb.senha && clienteDb.senha === hashSenha(senha)) {
      const usuarioCliente = { nome: clienteDb.nome, email: clienteDb.email, perfil: 'cliente' };
      return res.json({ token: gerarToken(usuarioCliente), usuario: usuarioCliente });
    }

    return res.status(401).json({ mensagem: 'E-mail, telefone ou senha incorretos.' });
  } catch (e) {
    next(e);
  }
}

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

export function permitir(...perfis) {
  return (req, res, next) => perfis.includes(req.usuario?.perfil)
    ? next()
    : res.status(403).json({ mensagem: 'Seu perfil não possui permissão para esta ação.' });
}