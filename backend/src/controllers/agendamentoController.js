import mongoose from "mongoose";
import { filtroAgendaAdministrativa, filtroClientesAdministrativos, limitarListaLegada } from '../services/escopoAdministrativo.js';
import { agendamentoAutorizado, mudarStatus, salvarAgendamento } from '../services/operacoesAgenda.js';
import { comTravaAgenda } from '../services/travaAgenda.js';
import { erroContexto } from '../services/contextoAgendamento.js';

import { Agendamento } from "../models/Agendamento.js";
import { Cliente } from "../models/Cliente.js";
import { Barbeiro } from "../models/Barbeiro.js";
import { Servico } from "../models/Servico.js";
import { liberarIntervalo } from '../services/disponibilidadeAgenda.js';

const campos = [
  "cliente",
  "barbeiro",
  "servico",
  "dataHora",
  "status",
  "observacoes",
];
const statusValidos = ["agendado", "confirmado", "concluido", "cancelado"];
const popular = [
  { path: "cliente", select: "nome telefone" },
  { path: "barbeiro", select: "nome" },
  { path: "servico", select: "nome preco duracao" },
];

async function validar(body, parcial = false) {
  if (!body || typeof body !== "object" || Array.isArray(body))
    return ["O corpo deve ser um objeto JSON."];
  const erros = Object.keys(body)
    .filter((c) => !campos.includes(c))
    .map((c) => `O campo '${c}' não é permitido.`);
  for (const campo of ["cliente", "barbeiro", "servico"]) {
    if (!parcial || campo in body)
      if (!mongoose.isObjectIdOrHexString(body[campo]))
        erros.push(`O campo ${campo} deve conter um ID válido.`);
  }
  if (!parcial || "dataHora" in body)
    if (!body.dataHora || Number.isNaN(Date.parse(body.dataHora)))
      erros.push("Informe uma data e hora válidas.");
  if ("status" in body && !statusValidos.includes(body.status))
    erros.push("Status inválido.");
  if (
    "observacoes" in body &&
    (typeof body.observacoes !== "string" ||
      body.observacoes.trim().length > 500)
  )
    erros.push("As observações devem ter até 500 caracteres.");
  if (!erros.length) {
    const verificacoes = [];
    if ("cliente" in body)
      verificacoes.push(
        Cliente.exists({ _id: body.cliente }).then((x) => {
          if (!x) erros.push("Cliente não encontrado.");
        }),
      );
    if ("barbeiro" in body)
      verificacoes.push(
        Barbeiro.exists({ _id: body.barbeiro }).then((x) => {
          if (!x) erros.push("Barbeiro não encontrado.");
        }),
      );
    if ("servico" in body)
      verificacoes.push(
        Servico.exists({ _id: body.servico }).then((x) => {
          if (!x) erros.push("Serviço não encontrado.");
        }),
      );
    await Promise.all(verificacoes);
  }
  return erros;
}
function dados(body) {
  return Object.fromEntries(
    campos
      .filter((c) => c in body)
      .map((c) => [c, typeof body[c] === "string" ? body[c].trim() : body[c]]),
  );
}
export async function listar(req, res, next) {
  try {
    res
      .status(200)
      .json(limitarListaLegada(await Agendamento.find(await filtroAgendaAdministrativa(req.usuario)).populate(popular).sort({ dataHora: 1 }).limit(501)));
  } catch (e) {
    next(e);
  }
}
export async function buscarPorId(req, res, next) {
  try {
    const item = await Agendamento.findOne({ _id: req.params.id, ...await filtroAgendaAdministrativa(req.usuario) }).populate(popular);
    if (!item)
      return res.status(404).json({ mensagem: "Agendamento não encontrado." });
    res.status(200).json(item);
  } catch (e) {
    next(e);
  }
}
export async function criar(req, res, next) {
  try {
    const erros = await validar(req.body);
    if (erros.length) return res.status(400).json({ mensagem: 'Dados inválidos.', erros });
    if (!await Cliente.exists({ _id: req.body.cliente, ...await filtroClientesAdministrativos(req.usuario) })) throw erroContexto(404, 'Cliente não encontrado ou não autorizado.');
    const item = await salvarAgendamento({ usuario: req.usuario, cliente: req.body.cliente, body: dados(req.body) });
    res.status(201).json(await item.populate(popular));
  } catch (e) { next(e); }
}
export async function atualizar(req, res, next) {
  try {
    const erros = await validar(req.body, true);
    if (!Object.keys(req.body ?? {}).length) erros.push('Informe ao menos um campo.');
    if (erros.length) return res.status(400).json({ mensagem: 'Dados inválidos.', erros });
    const camposAgenda = ['cliente', 'barbeiro', 'servico', 'dataHora'];
    let item;
    if (camposAgenda.some(c => c in req.body)) {
      // Fonte e destino autorizados; a gravação revalida a fonte sob a trava.
      const atual = await agendamentoAutorizado(req.params.id, req.usuario);
      if (req.body.cliente && !await Cliente.exists({ _id: req.body.cliente, ...await filtroClientesAdministrativos(req.usuario) })) throw erroContexto(404, 'Cliente não encontrado ou não autorizado.');
      const body = { cliente: String(atual.cliente), barbeiro: String(atual.barbeiro), servico: String(atual.servico), dataHora: atual.dataHora, ...dados(req.body), barbearia: atual.barbearia ? String(atual.barbearia) : undefined };
      body.versao = new Date(atual.updatedAt).toISOString();
      item = await salvarAgendamento({ usuario: req.usuario, cliente: body.cliente, body, id: req.params.id });
    } else item = await mudarStatus({ usuario: req.usuario, id: req.params.id, ...dados(req.body) });
    res.json(await item.populate(popular));
  } catch (e) { next(e); }
}
export async function excluir(req, res, next) {
  try {
    await comTravaAgenda(async () => {
      const atual = await agendamentoAutorizado(req.params.id, req.usuario);
      if (atual.status === 'concluido') throw erroContexto(409, 'Atendimentos concluídos devem ser preservados para histórico e fidelidade.');
      const resultado = await Agendamento.deleteOne({ _id: atual._id, updatedAt: atual.updatedAt ?? { $exists: false } });
      if (!resultado.deletedCount) throw erroContexto(409, 'O agendamento foi alterado. Recarregue a agenda.');
      await liberarIntervalo(atual._id);
    });
    res.json({ mensagem: 'Agendamento excluído com sucesso.' });
  } catch (e) { next(e); }
}
