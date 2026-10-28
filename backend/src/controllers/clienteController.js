import { Cliente } from "../models/Cliente.js";
import {
  filtroClientesAdministrativos,
  limitarListaLegada,
} from "../services/escopoAdministrativo.js";
import { idsUnidades } from "../services/autorizacaoUnidade.js";
import { Agendamento } from "../models/Agendamento.js";
import { Assinatura } from "../models/Assinatura.js";
import { MovimentoFidelidade } from "../models/MovimentoFidelidade.js";
import { comTravaAgenda } from "../services/travaAgenda.js";

function publico(item, usuario) {
  const x = item.toObject();
  const proprio = x.cadastradoPor === usuario.email;
  delete x.cadastradoPor;
  if (!proprio) x.observacoes = "";
  return { ...x, podeEditar: proprio };
}

const campos = ["nome", "telefone", "email", "observacoes", "ativo"];
const emailValido = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validar(body, parcial = false) {
  if (!body || typeof body !== "object" || Array.isArray(body))
    return ["O corpo deve ser um objeto JSON."];
  const erros = Object.keys(body)
    .filter((c) => !campos.includes(c))
    .map((c) => `O campo '${c}' não é permitido.`);
  if (!parcial || "nome" in body)
    if (
      typeof body.nome !== "string" ||
      !body.nome.trim() ||
      body.nome.trim().length > 100
    )
      erros.push("Informe um nome de até 100 caracteres.");
  if (!parcial || "telefone" in body)
    if (
      typeof body.telefone !== "string" ||
      !body.telefone.trim() ||
      body.telefone.trim().length > 20
    )
      erros.push("Informe um telefone de até 20 caracteres.");
  if (
    "email" in body &&
    (typeof body.email !== "string" ||
      (body.email.trim() && !emailValido.test(body.email.trim())) ||
      body.email.trim().length > 150)
  )
    erros.push("Informe um e-mail válido de até 150 caracteres.");
  if (
    "observacoes" in body &&
    (typeof body.observacoes !== "string" ||
      body.observacoes.trim().length > 500)
  )
    erros.push("As observações devem ter até 500 caracteres.");
  if ("ativo" in body && typeof body.ativo !== "boolean")
    erros.push("O campo ativo deve ser booleano.");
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
    res.status(200).json(
      limitarListaLegada(
        await Cliente.find(await filtroClientesAdministrativos(req.usuario))
          .select(
            "nome telefone email ativo observacoes createdAt updatedAt +cadastradoPor",
          )
          .sort({ nome: 1 })
          .limit(501),
      ).map((x) => publico(x, req.usuario)),
    );
  } catch (e) {
    next(e);
  }
}
export async function buscarPorId(req, res, next) {
  try {
    const item = await Cliente.findOne({
      _id: req.params.id,
      ...(await filtroClientesAdministrativos(req.usuario)),
    }).select(
      "nome telefone email ativo observacoes createdAt updatedAt +cadastradoPor",
    );
    if (!item)
      return res.status(404).json({ mensagem: "Cliente não encontrado." });
    res.status(200).json(publico(item, req.usuario));
  } catch (e) {
    next(e);
  }
}
export async function criar(req, res, next) {
  try {
    return await comTravaAgenda(async () => {
      const erros = validar(req.body);
      if (erros.length)
        return res.status(400).json({ mensagem: "Dados inválidos.", erros });
      if (!(await idsUnidades(req.usuario)).length)
        return res
          .status(403)
          .json({ mensagem: "Nenhuma unidade autorizada." });
      if (
        req.body.email?.trim() &&
        (await Cliente.exists({ email: req.body.email.trim().toLowerCase() }))
      )
        return res
          .status(409)
          .json({ mensagem: "Já existe um cadastro com este e-mail." });
      res.status(201).json(
        publico(
          await Cliente.create({
            ...dados(req.body),
            cadastradoPor: req.usuario.email,
          }),
          req.usuario,
        ),
      );
    });
  } catch (e) {
    next(e);
  }
}
export async function atualizar(req, res, next) {
  try {
    const erros = validar(req.body, true);
    if (!Object.keys(req.body ?? {}).length)
      erros.push("Informe ao menos um campo.");
    if (erros.length)
      return res.status(400).json({ mensagem: "Dados inválidos.", erros });
    if (!(await idsUnidades(req.usuario)).length)
      return res.status(403).json({ mensagem: "Nenhuma unidade autorizada." });
    if ("email" in req.body) {
      const atual = await Cliente.findOne({
        _id: req.params.id,
        cadastradoPor: req.usuario.email,
      });
      if (!atual || atual.email !== req.body.email.trim().toLowerCase())
        return res.status(403).json({
          mensagem:
            "A identidade de acesso não pode ser alterada por este formulário.",
        });
    }
    const item = await Cliente.findOneAndUpdate(
      { _id: req.params.id, cadastradoPor: req.usuario.email },
      dados(req.body),
      { returnDocument: "after", runValidators: true },
    ).select("+cadastradoPor");
    if (!item)
      return res.status(404).json({ mensagem: "Cliente não encontrado." });
    res.status(200).json(publico(item, req.usuario));
  } catch (e) {
    next(e);
  }
}
export async function excluir(req, res, next) {
  try {
    return await comTravaAgenda(async () => {
      if (!(await idsUnidades(req.usuario)).length)
        return res
          .status(403)
          .json({ mensagem: "Nenhuma unidade autorizada." });
      if (
        !(await Cliente.exists({
          _id: req.params.id,
          cadastradoPor: req.usuario.email,
        }))
      )
        return res.status(404).json({ mensagem: "Cliente não encontrado." });
      if (
        (await Agendamento.exists({ cliente: req.params.id })) ||
        (await Assinatura.exists({ cliente: req.params.id })) ||
        (await MovimentoFidelidade.exists({ cliente: req.params.id }))
      )
        return res
          .status(409)
          .json({ mensagem: "Cliente com histórico não pode ser excluído." });
      const item = await Cliente.findOneAndDelete({
        _id: req.params.id,
        cadastradoPor: req.usuario.email,
      });
      if (!item)
        return res.status(404).json({ mensagem: "Cliente não encontrado." });
      res.status(200).json({ mensagem: "Cliente excluído com sucesso." });
    });
  } catch (e) {
    next(e);
  }
}
