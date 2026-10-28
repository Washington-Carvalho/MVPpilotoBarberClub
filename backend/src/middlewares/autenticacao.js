import crypto from "node:crypto";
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
      Object.keys(body).some((k) => !["email", "senha"].includes(k)) ||
      typeof body.email !== "string" ||
      body.email.length > 150 ||
      typeof body.senha !== "string" ||
      !body.senha.length ||
      body.senha.length > 256
    ) {
      return res
        .status(400)
        .json({ mensagem: "Informe e-mail e senha válidos." });
    }
    if (!contas) validarConfiguracaoAutenticacao();
    const email = body.email.trim().toLowerCase();
    const u = contas.find((c) => c.email === email);
    const valida = verificarSenha(body.senha, u?.hash ?? hashFicticio);
    if (!u || !valida)
      return res.status(401).json({ mensagem: "E-mail ou senha incorretos." });
    if (u.perfil === "cliente")
      await Cliente.findOneAndUpdate(
        { email },
        {
          $setOnInsert: {
            nome: u.nome,
            telefone: process.env.CLIENTE_PHONE || "(00) 00000-0000",
            email,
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
