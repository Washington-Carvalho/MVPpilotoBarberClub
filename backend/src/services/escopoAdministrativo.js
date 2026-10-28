import { idsUnidades } from "./autorizacaoUnidade.js";
import { Barbeiro } from "../models/Barbeiro.js";
import { Agendamento } from "../models/Agendamento.js";
import { erroContexto } from "./contextoAgendamento.js";

export async function filtroAgendaAdministrativa(usuario) {
  const unidades = await idsUnidades(usuario);
  const profissionais = await Barbeiro.distinct("_id", {
    barbearia: { $in: unidades },
  });
  return {
    $or: [
      { barbearia: { $in: unidades } },
      { barbearia: null, barbeiro: { $in: profissionais } },
    ],
  };
}

export async function filtroClientesAdministrativos(usuario) {
  const unidades = await idsUnidades(usuario);
  if (!unidades.length) return { _id: { $in: [] } };
  const clientes = await Agendamento.distinct(
    "cliente",
    await filtroAgendaAdministrativa(usuario),
  );
  return {
    $or: [{ cadastradoPor: usuario.email }, { _id: { $in: clientes } }],
  };
}

export function limitarListaLegada(itens) {
  if (itens.length > 500)
    throw erroContexto(
      422,
      "Esta consulta excede 500 registros. Utilize as consultas por período ou paginadas.",
    );
  return itens;
}

export function administrarCatalogo(req, res, next) {
  const responsavel = process.env.CATALOGO_ADMIN_EMAIL?.trim().toLowerCase();
  if (
    req.usuario?.perfil !== "admin" ||
    !responsavel ||
    req.usuario.email !== responsavel
  ) {
    return res
      .status(403)
      .json({
        mensagem:
          "Somente o responsável configurado pelo catálogo compartilhado pode alterá-lo.",
      });
  }
  next();
}
