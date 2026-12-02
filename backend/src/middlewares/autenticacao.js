import crypto from "node:crypto";
import mongoose from "mongoose";
import { Barbeiro } from "../models/Barbeiro.js";
import { Barbearia } from "../models/Barbearia.js";
import { comTravaAgenda } from "../services/travaAgenda.js";
import { erroContexto } from "../services/contextoAgendamento.js";
import { Cliente } from "../models/Cliente.js";
import { profissionalDaSessao } from "../services/autorizacaoUnidade.js";
import {
  contasConfiguradas,
  hashSenha,
  segredoSessao,
  verificarSenha,
} from "../services/credenciais.js";

const hashFicticio = hashSenha(crypto.randomBytes(32).toString("hex"));
const tentativas = new Map();
const janela = 15 * 60 * 1000;
const perfis = ["admin", "recepcao", "barbeiro", "cliente"];
let contas;
export function validarConfiguracaoAutenticacao() {
  segredoSessao();
  contas = contasConfiguradas();
  if (!contas.length)
    throw new Error("Configure ao menos uma conta de acesso.");
}
function assinar(valor) {
  return crypto
    .createHmac("sha256", segredoSessao())
    .update(valor)
    .digest("base64url");
}

export async function login(req, res, next) {
  try {
    const agora = Date.now();
    for (const [chave, entrada] of tentativas)
      if (entrada.ate <= agora) tentativas.delete(chave);
    const ip = req.ip || req.socket?.remoteAddress || "local";
    const entrada = tentativas.get(ip) ?? { total: 0, ate: agora + janela };
    if (
      entrada.total >= 20 ||
      (!tentativas.has(ip) && tentativas.size >= 10000)
    ) {
      res.set?.(
        "Retry-After",
        String(Math.max(1, Math.ceil((entrada.ate - agora) / 1000))),
      );
      return res
        .status(429)
        .json({
          mensagem:
            "Muitas tentativas. Aguarde alguns minutos e tente novamente.",
        });
    }
    entrada.total++;
    tentativas.set(ip, entrada);
    const body = req.body;
    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      Object.keys(body).some((k) => !["email", "identificador", "senha"].includes(k)) ||
      typeof (body.identificador ?? body.email) !== "string" ||
      (body.identificador ?? body.email).length > 150 ||
      typeof body.senha !== "string" ||
      !body.senha.length ||
      body.senha.length > 256
    ) {
      return res
        .status(400)
        .json({ mensagem: "Informe e-mail e senha válidos." });
    }
    if (!contas) validarConfiguracaoAutenticacao();
    const identificador = (body.identificador ?? body.email).trim().toLowerCase();
    const email = identificador.includes("@") ? identificador : null;
    const telefone = email ? null : identificador.replace(/\D/g, "");
    let u = contas.find((c) => email ? c.email === email : c.perfil === "cliente" &&
      telefone && telefone === process.env.CLIENTE_PHONE?.replace(/\D/g, ""));
    const configurada = !!u;
    let valida = verificarSenha(body.senha, u?.hash ?? hashFicticio);
    if (!u && mongoose.connection.readyState === 1 && (email || /^\d{10,13}$/.test(telefone || ""))) {
      const filtro = email ? { email, ativo: true } : { telefone: regexTelefone(telefone), ativo: true };
      const profissionais = await Barbeiro.find(filtro).select("+senha").limit(2);
      const clientes = await Cliente.find(filtro).select("+senha").limit(2);
      const candidatos = [
        ...profissionais.map(doc => ({ doc, modelo: Barbeiro, perfil: "barbeiro" })),
        ...clientes.map(doc => ({ doc, modelo: Cliente, perfil: "cliente" })),
      ].filter(c => !contas.some(conta => conta.email === c.doc.email));
      if (candidatos.length === 1) {
        const { doc, modelo, perfil } = candidatos[0];
        valida = verificarSenha(body.senha, doc.senha);
        if (!valida && /^[a-f0-9]{64}$/.test(doc.senha || "")) {
          const legado = crypto.createHmac("sha256", segredoSessao()).update(body.senha).digest();
          valida = crypto.timingSafeEqual(legado, Buffer.from(doc.senha, "hex"));
          if (valida) await modelo.updateOne({ _id: doc._id, senha: doc.senha }, { $set: { senha: hashSenha(body.senha) } });
        }
        if (valida) u = { nome: doc.nome, email: doc.email, perfil };
      }
    }
    if (!u || !valida)
      return res.status(401).json({ mensagem: "E-mail, telefone ou senha incorretos." });
    if (configurada && u.perfil === "cliente")
      await Cliente.findOneAndUpdate(
        { email: u.email },
        {
          $setOnInsert: {
            nome: u.nome,
            telefone: process.env.CLIENTE_PHONE || "(00) 00000-0000",
            email: u.email,
            ativo: true,
          },
        },
        { upsert: true },
      );
    if (u.perfil === "barbeiro" && !(await profissionalDaSessao(u)))
      return res
        .status(403)
        .json({
          mensagem:
            "Seu perfil profissional precisa estar vinculado a uma barbearia ativa. Procure o gestor.",
        });
    const usuario = { nome: u.nome, email: u.email, perfil: u.perfil };
    const payload = Buffer.from(
      JSON.stringify({ ...usuario, exp: agora + 28800000 }),
    ).toString("base64url");
    res.set?.("Cache-Control", "no-store");
    res.json({ token: `${payload}.${assinar(payload)}`, usuario });
  } catch (erro) {
    next(erro);
  }
}

export function autenticar(req, res, next) {
  const cabecalho = req.headers.authorization;
  if (typeof cabecalho !== "string")
    return res.status(401).json({ mensagem: "Faça login para continuar." });
  try {
    if (cabecalho.length > 2048 || !/^Bearer [\w-]+\.[\w-]+$/.test(cabecalho))
      throw new Error();
    const [payload, assinatura] = cabecalho.slice(7).split(".");
    const esperado = Buffer.from(assinar(payload));
    const recebido = Buffer.from(assinatura);
    if (
      recebido.length !== esperado.length ||
      !crypto.timingSafeEqual(recebido, esperado)
    )
      throw new Error();
    const usuario = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (
      !Number.isSafeInteger(usuario.exp) ||
      usuario.exp <= Date.now() ||
      usuario.exp > Date.now() + 28800000 ||
      !perfis.includes(usuario.perfil) ||
      typeof usuario.email !== "string" ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(usuario.email)
    )
      throw new Error();
    req.usuario = {
      nome: usuario.nome,
      email: usuario.email,
      perfil: usuario.perfil,
      exp: usuario.exp,
    };
    res.set?.("Cache-Control", "no-store");
    next();
  } catch {
    return res
      .status(401)
      .json({ mensagem: "Sua sessão expirou. Faça login novamente." });
  }
}

export function permitir(...papeis) {
  return (req, res, next) =>
    papeis.includes(req.usuario?.perfil)
      ? next()
      : res
          .status(403)
          .json({
            mensagem: "Seu perfil não possui permissão para esta ação.",
          });
}

function regexTelefone(digitos) {
  const numero = digitos.startsWith("55") && digitos.length >= 12 ? digitos.slice(2) : digitos;
  return new RegExp("^(?:\\D*55)?\\D*" + numero.split("").join("\\D*") + "\\D*$");
}

export async function listarBarbeariasPublicas(_req, res, next) {
  try { res.json(await Barbearia.find({ ativo: true }).select("_id nome cidade").sort({ nome: 1 })); }
  catch (erro) { next(erro); }
}

export async function registrar(req, res, next) {
  try {
    res.set?.("Cache-Control", "no-store");
    const b = req.body;
    const campos = ["nome", "email", "telefone", "senha", "perfil", "barbearia"];
    if (!b || typeof b !== "object" || Array.isArray(b) ||
        Object.keys(b).some(k => !campos.includes(k)) ||
        ["nome", "email", "telefone", "senha"].some(k => typeof b[k] !== "string") ||
        !b.nome.trim() || b.nome.length > 100 || b.email.length > 150 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email.trim()) ||
        b.telefone.length > 20 || !/^\d{10,13}$/.test(b.telefone.replace(/\D/g, "")) ||
        b.senha.length < 3 || b.senha.length > 256 ||
        (b.perfil !== undefined && !["cliente", "barbeiro"].includes(b.perfil))) {
      return res.status(400).json({ mensagem: "Informe nome, e-mail, telefone e senha válidos." });
    }
    if (!contas) validarConfiguracaoAutenticacao();
    const email = b.email.trim().toLowerCase();
    if (contas.some(c => c.email === email))
      return res.status(409).json({ mensagem: "Este e-mail já está cadastrado." });
    const perfil = b.perfil || "cliente";
    if (perfil === "barbeiro" && (typeof b.barbearia !== "string" || !mongoose.isObjectIdOrHexString(b.barbearia)))
      return res.status(400).json({ mensagem: "Selecione uma barbearia válida." });
    const usuario = await comTravaAgenda(async () => {
      const filtro = { $or: [{ email }, { telefone: regexTelefone(b.telefone.replace(/\D/g, "")) }] };
      if (await Cliente.exists(filtro) || await Barbeiro.exists(filtro))
        throw erroContexto(409, "E-mail ou telefone já cadastrado.");
      if (perfil === "barbeiro" && !await Barbearia.exists({ _id: b.barbearia, ativo: true }))
        throw erroContexto(400, "Selecione uma barbearia ativa.");
      const Modelo = perfil === "barbeiro" ? Barbeiro : Cliente;
      const doc = await Modelo.create({
        nome: b.nome.trim(), email, telefone: b.telefone.trim(), senha: hashSenha(b.senha),
        ativo: perfil === "cliente", ...(perfil === "barbeiro" ? { barbearia: b.barbearia } : {}),
      });
      return { nome: doc.nome, email: doc.email, perfil };
    });
    if (perfil === "barbeiro")
      return res.status(201).json({ pendente: true, mensagem: "Cadastro recebido. Aguarde a ativação pelo gestor da unidade." });
    const payload = Buffer.from(JSON.stringify({ ...usuario, exp: Date.now() + 28800000 })).toString("base64url");
    res.status(201).json({ token: payload + "." + assinar(payload), usuario });
  } catch (erro) { next(erro); }
}
