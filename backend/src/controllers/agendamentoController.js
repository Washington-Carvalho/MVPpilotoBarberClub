import mongoose from "mongoose";
import { contextoAgendamento } from "../services/contextoAgendamento.js";
import { Agendamento } from "../models/Agendamento.js";
import { Cliente } from "../models/Cliente.js";
import { Barbeiro } from "../models/Barbeiro.js";
import { Servico } from "../models/Servico.js";
import {
  liberarIntervalo,
  reservarIntervalo,
  validarDisponibilidade,
} from "../services/disponibilidadeAgenda.js";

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
      .json(await Agendamento.find().populate(popular).sort({ dataHora: 1 }));
  } catch (e) {
    next(e);
  }
}
export async function buscarPorId(req, res, next) {
  try {
    const item = await Agendamento.findById(req.params.id).populate(popular);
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
    let disponibilidade;
    if (!erros.length) {
      disponibilidade = await validarDisponibilidade({
        barbeiro: req.body.barbeiro,
        servico: req.body.servico,
        dataHora: req.body.dataHora,
      });
      if (disponibilidade.erro) erros.push(disponibilidade.erro);
    }
    if (erros.length)
      return res.status(400).json({ mensagem: "Dados inválidos.", erros });
    const contexto = await contextoAgendamento({
      barbeiro: req.body.barbeiro,
      usuario: req.usuario,
    });
    const id = new mongoose.Types.ObjectId();
    await reservarIntervalo({
      agendamento: id,
      barbeiro: req.body.barbeiro,
      dataHora: req.body.dataHora,
      duracao: disponibilidade.duracao,
    });
    try {
      const item = await Agendamento.create({
        _id: id,
        ...dados(req.body),
        ...contexto,
      });
      res.status(201).json(await item.populate(popular));
    } catch (e) {
      await liberarIntervalo(id);
      throw e;
    }
  } catch (e) {
    next(e);
  }
}
export async function atualizar(req, res, next) {
  try {
    const erros = await validar(req.body, true);
    if (!Object.keys(req.body ?? {}).length)
      erros.push("Informe ao menos um campo.");
    const atual = await Agendamento.findById(req.params.id);
    if (!atual)
      return res.status(404).json({ mensagem: "Agendamento não encontrado." });
    const combinado = {
      barbeiro: req.body.barbeiro ?? atual.barbeiro,
      servico: req.body.servico ?? atual.servico,
      dataHora: req.body.dataHora ?? atual.dataHora,
      status: req.body.status ?? atual.status,
    };
    let disponibilidade;
    if (!erros.length && combinado.status !== "cancelado") {
      disponibilidade = await validarDisponibilidade({
        ...combinado,
        ignorarId: req.params.id,
      });
      if (disponibilidade.erro) erros.push(disponibilidade.erro);
    }
    if (erros.length)
      return res.status(400).json({ mensagem: "Dados inválidos.", erros });
    let contexto = {};
    if (
      ("barbeiro" in req.body &&
        String(combinado.barbeiro) !== String(atual.barbeiro)) ||
      (combinado.status !== "cancelado" &&
        ("barbeiro" in req.body ||
          "dataHora" in req.body ||
          "servico" in req.body))
    ) {
      contexto = await contextoAgendamento({
        barbearia: atual.barbearia ? String(atual.barbearia) : undefined,
        barbeiro: String(combinado.barbeiro),
        usuario: req.usuario,
      });
    }
    if (combinado.status !== "cancelado")
      await reservarIntervalo({
        agendamento: atual._id,
        barbeiro: combinado.barbeiro,
        dataHora: combinado.dataHora,
        duracao: disponibilidade.duracao,
      });
    const item = await Agendamento.findByIdAndUpdate(
      req.params.id,
      { ...dados(req.body), ...contexto },
      { returnDocument: "after", runValidators: true },
    ).populate(popular);
    if (combinado.status === "cancelado") await liberarIntervalo(atual._id);
    res.status(200).json(item);
  } catch (e) {
    next(e);
  }
}
export async function excluir(req, res, next) {
  try {
    const item = await Agendamento.findByIdAndDelete(req.params.id);
    if (!item)
      return res.status(404).json({ mensagem: "Agendamento não encontrado." });
    await liberarIntervalo(item._id);
    res.status(200).json({ mensagem: "Agendamento excluído com sucesso." });
  } catch (e) {
    next(e);
  }
}
