import { Plano } from '../models/Plano.js';
import { Assinatura } from '../models/Assinatura.js';
import { PeriodoAssinatura } from '../models/PeriodoAssinatura.js';
import { ConsumoAssinatura } from '../models/ConsumoAssinatura.js';
import { EventoAssinatura } from '../models/EventoAssinatura.js';
import { Servico } from '../models/Servico.js';
import { ServicoUnidade } from '../models/ServicoUnidade.js';
import { Agendamento } from '../models/Agendamento.js';
import { paginacao } from '../services/paginacao.js';
import { clienteFidelidade, objectId, somenteCampos, unidadeFidelidade, processarCredito } from '../services/fidelidade.js';
import { salvarPlano, solicitarAssinatura, vincularServico } from '../services/planos.js';
import { assinaturaAutorizada, alterarAssinatura, confirmarPagamentoManual, reconciliarEventos, solicitarCancelamento, statusEfetivo } from '../services/assinaturas.js';
import { coberturaDisponivel, processarConsumo } from '../services/beneficiosAssinatura.js';
import { comTravaAgenda } from '../services/travaAgenda.js';
import { erroContexto, validarIdContexto } from '../services/contextoAgendamento.js';
import { partesLocais } from '../services/tempoAgenda.js';

const executar = fn => async (req, res, next) => { try { res.json(await fn(req)); } catch (erro) { next(erro); } };
const paginaDe = (itens, pagina, limite) => ({ itens: itens.slice(0, limite), pagina, temProxima: itens.length > limite });
async function paginar(model, filtro, query, select = '', populate) {
  const { pagina, limite } = paginacao(query);
  let consulta = model.find(filtro).select(select).sort({ createdAt: -1, _id: -1 }).skip((pagina - 1) * limite).limit(limite + 1);
  if (populate) consulta = consulta.populate(populate);
  return paginaDe(await consulta, pagina, limite);
}

export const catalogo = executar(async req => {
  await unidadeFidelidade(req.usuario, req.params.unidade);
  const { pagina, limite } = paginacao(req.query);
  const itens = await Plano.aggregate([
    { $match: { barbearia: objectId(req.params.unidade) } },
    { $sort: { plano: 1, versao: -1 } }, { $group: { _id: '$plano', atual: { $first: '$$ROOT' } } },
    { $replaceRoot: { newRoot: '$atual' } },
    ...(req.usuario.perfil === 'cliente' ? [{ $match: { ativo: true } }] : []),
    { $sort: { nome: 1, plano: 1 } }, { $skip: (pagina - 1) * limite }, { $limit: limite + 1 }, { $project: { responsavel: 0 } }
  ]);
  return paginaDe(itens, pagina, limite);
});
export const gravarPlano = executar(req => salvarPlano(req.usuario, req.params.unidade, req.body, req.params.id));
export const vincular = executar(req => vincularServico(req.usuario, req.params.unidade, req.body));
export const servicos = executar(async req => {
  await unidadeFidelidade(req.usuario, req.params.unidade, true);
  const pagina = await paginar(Servico, { ativo: true }, req.query, 'nome preco duracao');
  const vinculos = await ServicoUnidade.find({ barbearia: req.params.unidade, ativo: true, servico: { $in: pagina.itens.map(s => s._id) } });
  return { ...pagina, itens: pagina.itens.map(s => ({ ...s.toObject(), vinculado: vinculos.some(v => String(v.servico) === String(s._id)) })) };
});
export const solicitar = executar(req => solicitarAssinatura(req.usuario, req.params.unidade, req.body));
export const listar = executar(async req => {
  somenteCampos(req.query, ['pagina', 'limite']);
  await unidadeFidelidade(req.usuario, req.params.unidade);
  const filtro = { barbearia: req.params.unidade };
  if (req.usuario.perfil === 'cliente') filtro.cliente = (await clienteFidelidade(req.usuario))._id;
  const pagina = await paginar(Assinatura, filtro, req.query, '', { path: 'cliente', select: 'nome' });
  return { ...pagina, itens: await Promise.all(pagina.itens.map(async a => ({ ...a.toObject(), statusEfetivo: await statusEfetivo(a) }))) };
});
export const detalhe = executar(async req => {
  const a = await assinaturaAutorizada(req.usuario, req.params.unidade, req.params.id);
  const periodo = await PeriodoAssinatura.findOne({ assinatura: a._id, aplicado: true, inicio: { $lte: new Date() }, fim: { $gt: new Date() } });
  const usados = periodo ? await ConsumoAssinatura.aggregate([{ $match: { periodo: periodo._id } }, { $group: { _id: '$servico', quantidade: { $sum: 1 } } }]) : [];
  const ultimo = await PeriodoAssinatura.findOne({ assinatura: a._id }).sort({ fim: -1 });
  const hoje = partesLocais(new Date(), a.timezone).data;
  return { assinatura: a, statusEfetivo: await statusEfetivo(a), proximoInicio: ultimo && ultimo.dataFinalExclusiva >= hoje ? ultimo.dataFinalExclusiva : hoje, periodo, beneficios: (periodo?.beneficios ?? []).map(b => ({ ...b.toObject(), utilizados: usados.find(u => String(u._id) === String(b.servico))?.quantidade ?? 0 })) };
});
export const periodos = executar(async req => {
  const a = await assinaturaAutorizada(req.usuario, req.params.unidade, req.params.id);
  return paginar(PeriodoAssinatura, { assinatura: a._id }, req.query);
});
export const consumos = executar(async req => {
  const a = await assinaturaAutorizada(req.usuario, req.params.unidade, req.params.id);
  return paginar(ConsumoAssinatura, { assinatura: a._id }, req.query, '', { path: 'servico', select: 'nome' });
});
export const eventos = executar(async req => {
  const a = await assinaturaAutorizada(req.usuario, req.params.unidade, req.params.id);
  return paginar(EventoAssinatura, { assinatura: a._id }, req.query, req.usuario.perfil === 'admin' ? '+responsavel' : '');
});
export const cancelarSolicitacao = executar(async req => { somenteCampos(req.body, []); return solicitarCancelamento(req.usuario, req.params.unidade, req.params.id); });
export const alterar = executar(req => alterarAssinatura(req.usuario, req.params.unidade, req.params.id, req.body));
export const pagar = executar(req => confirmarPagamentoManual(req.usuario, req.params.unidade, req.params.id, req.body));
export const cobertura = executar(async req => {
  somenteCampos(req.query, ['servico', 'dataHora']); validarIdContexto(req.query.servico, 'o serviço');
  if (typeof req.query.dataHora !== 'string' || !Number.isFinite(Date.parse(req.query.dataHora))) throw erroContexto(400, 'Informe a data do atendimento.');
  const cliente = await clienteFidelidade(req.usuario);
  const a = await Assinatura.findOne({ cliente: cliente._id, barbearia: req.params.unidade, status: 'ativa' });
  if (!a) return { cobertura: null };
  try { return { cobertura: await coberturaDisponivel({ assinatura: String(a._id), cliente: cliente._id, barbearia: req.params.unidade, servico: req.query.servico, dataHora: req.query.dataHora }), nome: a.nome }; }
  catch (erro) { if (erro.status === 422) return { cobertura: null, mensagem: erro.message }; throw erro; }
});
export const pendencias = executar(async req => {
  await unidadeFidelidade(req.usuario, req.params.unidade, true);
  return paginar(Agendamento, { barbearia: req.params.unidade, 'cobertura.estado': { $in: ['pendente', 'divergente'] } }, req.query, 'cliente servico concluidoEm cobertura', [{ path: 'cliente', select: 'nome' }, { path: 'servico', select: 'nome' }]);
});
export const recuperar = executar(async req => {
  somenteCampos(req.body, []);
  await unidadeFidelidade(req.usuario, req.params.unidade, true);
  let processados = 0, falhas = 0;
  const contratos = await PeriodoAssinatura.find({ barbearia: req.params.unidade, aplicado: false }).select('assinatura').limit(50);
  const eventosPendentes = await EventoAssinatura.find({ barbearia: req.params.unidade, aplicado: false }).select('assinatura').limit(50);
  for (const id of new Set([...contratos, ...eventosPendentes].map(p => String(p.assinatura)))) {
    try { await comTravaAgenda(() => reconciliarEventos(id)); processados++; } catch { falhas++; }
  }
  const itens = await Agendamento.find({ barbearia: req.params.unidade, 'cobertura.estado': 'pendente', status: 'concluido' }).limit(50);
  for (const item of itens) {
    try { await processarConsumo(item._id); await processarCredito(item._id); processados++; } catch { falhas++; }
  }
  return { processados, falhas };
});
export const resolverDivergencia = executar(async req => {
  somenteCampos(req.body, ['justificativa']); validarIdContexto(req.params.id, 'o atendimento');
  if (typeof req.body.justificativa !== 'string' || req.body.justificativa.trim().length < 5 || req.body.justificativa.length > 500) throw erroContexto(400, 'Informe justificativa de 5 a 500 caracteres.');
  await unidadeFidelidade(req.usuario, req.params.unidade, true);
  await comTravaAgenda(async () => {
    const a = await Agendamento.findOne({ _id: req.params.id, barbearia: req.params.unidade, status: 'concluido' });
    if (!a) throw erroContexto(404, 'Atendimento não encontrado.');
    if (a.cobertura?.estado === 'avulso') return;
    if (a.cobertura?.estado !== 'divergente' || await ConsumoAssinatura.exists({ agendamento: a._id })) throw erroContexto(409, 'A cobertura não pode ser convertida em atendimento avulso.');
    await Agendamento.updateOne({ _id: a._id, 'cobertura.estado': 'divergente' }, { $set: { 'cobertura.estado': 'avulso', 'cobertura.motivo': req.body.justificativa.trim() }, $push: { historico: { acao: 'cobertura_avulsa', status: 'concluido', autor: req.usuario.email } } });
  });
  try { await processarCredito(req.params.id); } catch { /* Pendência original permanece recuperável. */ }
  return { mensagem: 'Divergência registrada como atendimento avulso. Nenhuma cobrança foi realizada.' };
});
