import mongoose from 'mongoose';
import { Plano } from '../models/Plano.js';
import { Servico } from '../models/Servico.js';
import { ServicoUnidade } from '../models/ServicoUnidade.js';
import { Barbearia } from '../models/Barbearia.js';
import { Assinatura } from '../models/Assinatura.js';
import { erroContexto, validarIdContexto } from './contextoAgendamento.js';
import { clienteFidelidade, somenteCampos, unidadeFidelidade } from './fidelidade.js';
import { comTravaAgenda } from './travaAgenda.js';

export function referenciaValida(referencia) {
  if (typeof referencia !== 'string' || !/^[0-9a-f-]{36}$/i.test(referencia)) throw erroContexto(400, 'Referência da operação inválida.');
}

export async function vincularServico(usuario, unidade, body) {
  somenteCampos(body, ['servico']); validarIdContexto(body.servico, 'o serviço');
  return comTravaAgenda(async () => {
    await unidadeFidelidade(usuario, unidade, true);
    if (!await Servico.exists({ _id: body.servico, ativo: true })) throw erroContexto(422, 'Serviço inexistente ou inativo.');
    return ServicoUnidade.findOneAndUpdate({ barbearia: unidade, servico: body.servico }, { $set: { ativo: true, responsavel: usuario.email } }, { upsert: true, returnDocument: 'after', runValidators: true });
  });
}

export async function salvarPlano(usuario, unidade, body, id) {
  somenteCampos(body, ['nome', 'descricao', 'precoCentavos', 'beneficios', 'ativo', 'versao']);
  if (id) validarIdContexto(id, 'o plano');
  if (typeof body.nome !== 'string' || !body.nome.trim() || body.nome.trim().length > 100 || typeof body.descricao !== 'string' || body.descricao.length > 500 || !Number.isSafeInteger(body.precoCentavos) || body.precoCentavos < 1 || body.precoCentavos > 100000000 || typeof body.ativo !== 'boolean' || !Number.isInteger(body.versao) || body.versao < 0 || !Array.isArray(body.beneficios) || !body.beneficios.length || body.beneficios.length > 30) throw erroContexto(400, 'Revise nome, preço em centavos, versão e benefícios do plano.');
  const ids = new Set();
  for (const beneficio of body.beneficios) {
    somenteCampos(beneficio, ['servico', 'quantidade']); validarIdContexto(beneficio.servico, 'o serviço');
    if (ids.has(beneficio.servico.toLowerCase()) || !Number.isInteger(beneficio.quantidade) || beneficio.quantidade < 1 || beneficio.quantidade > 100) throw erroContexto(400, 'Use serviços únicos e quantidades entre 1 e 100.');
    ids.add(beneficio.servico.toLowerCase());
  }
  return comTravaAgenda(async () => {
    await unidadeFidelidade(usuario, unidade, true);
    const anterior = id ? await Plano.findOne({ plano: id, barbearia: unidade }).sort({ versao: -1 }) : null;
    if (id && !anterior) throw erroContexto(404, 'Plano não encontrado.');
    if (body.versao !== (anterior?.versao ?? 0)) throw erroContexto(409, 'O plano mudou. Atualize antes de salvar.');
    const beneficios = [];
    for (const b of body.beneficios) {
      const [vinculo, servico] = await Promise.all([ServicoUnidade.exists({ barbearia: unidade, servico: b.servico, ativo: true }), Servico.findOne({ _id: b.servico, ativo: true })]);
      if (!vinculo || !servico) throw erroContexto(422, 'O serviço precisa estar ativo e vinculado a esta unidade.');
      beneficios.push({ servico: servico._id, nome: servico.nome, quantidade: b.quantidade });
    }
    return Plano.create({ ...body, nome: body.nome.trim(), beneficios, plano: anterior?.plano ?? new mongoose.Types.ObjectId(), barbearia: unidade, versao: body.versao + 1, responsavel: usuario.email });
  });
}

export async function solicitarAssinatura(usuario, unidade, body) {
  if (usuario.perfil !== 'cliente') throw erroContexto(403, 'Somente o cliente pode solicitar sua assinatura.');
  somenteCampos(body, ['plano', 'versao', 'referencia']); validarIdContexto(body.plano, 'o plano'); referenciaValida(body.referencia);
  return comTravaAgenda(async () => {
    const cliente = await clienteFidelidade(usuario);
    const repetida = await Assinatura.findOne({ cliente: cliente._id, referencia: body.referencia });
    if (repetida) {
      if (String(repetida.barbearia) !== unidade || String(repetida.plano) !== body.plano || repetida.planoVersao !== body.versao) throw erroContexto(409, 'Referência já utilizada.');
      return repetida;
    }
    const barbearia = await Barbearia.findOne({ _id: unidade, ativo: true });
    if (!barbearia) throw erroContexto(404, 'Unidade indisponível.');
    const plano = await Plano.findOne({ plano: body.plano, barbearia: unidade }).sort({ versao: -1 });
    if (!plano?.ativo || plano.versao !== body.versao) throw erroContexto(409, 'Plano indisponível ou alterado. Atualize o catálogo.');
    if (await Assinatura.exists({ cliente: cliente._id, barbearia: unidade, aberta: true })) throw erroContexto(409, 'Você já possui uma assinatura aberta nesta unidade.');
    return Assinatura.create({ cliente: cliente._id, barbearia: unidade, plano: plano.plano, planoVersao: plano.versao, nome: plano.nome, precoCentavos: plano.precoCentavos, beneficios: plano.beneficios, timezone: barbearia.timezone, referencia: body.referencia });
  });
}
