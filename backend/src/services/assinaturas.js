import { Assinatura } from '../models/Assinatura.js';
import { PeriodoAssinatura } from '../models/PeriodoAssinatura.js';
import { EventoAssinatura } from '../models/EventoAssinatura.js';
import { erroContexto, validarIdContexto } from './contextoAgendamento.js';
import { clienteFidelidade, somenteCampos, unidadeFidelidade } from './fidelidade.js';
import { referenciaValida } from './planos.js';
import { partesLocais } from './tempoAgenda.js';
import { periodoMensal } from './periodosAssinatura.js';
import { comTravaAgenda } from './travaAgenda.js';

export async function assinaturaAutorizada(usuario, unidade, id, administrativa = false) {
  validarIdContexto(id, 'a assinatura');
  await unidadeFidelidade(usuario, unidade, administrativa);
  const filtro = { _id: id, barbearia: unidade };
  if (usuario.perfil === 'cliente') filtro.cliente = (await clienteFidelidade(usuario))._id;
  else if (usuario.perfil !== 'admin') throw erroContexto(403, 'Acesso administrativo necessário.');
  const assinatura = await Assinatura.findOne(filtro);
  if (!assinatura) throw erroContexto(404, 'Assinatura não encontrada.');
  return assinatura;
}

export async function statusEfetivo(assinatura, agora = new Date()) {
  if (assinatura.status !== 'ativa') return assinatura.status;
  return await PeriodoAssinatura.exists({ assinatura: assinatura._id, aplicado: true, inicio: { $lte: agora }, fim: { $gt: agora } }) ? 'ativa' : 'expirada';
}

// Retomável: o evento guarda a revisão e a transição já autorizadas.
export async function aplicarEvento(evento) {
  if (evento.aplicado) return;
  const status = { ativar: 'ativa', renovar: 'ativa', suspender: 'suspensa', reativar: 'ativa', cancelar: 'cancelada' }[evento.acao];
  const dados = { status, aberta: status !== 'cancelada', revisao: evento.revisaoAnterior + 1 };
  if (evento.acao === 'ativar') dados.ativadaEm = evento.createdAt;
  const resultado = await Assinatura.updateOne({ _id: evento.assinatura, revisao: evento.revisaoAnterior }, { $set: dados });
  if (!resultado.matchedCount && !await Assinatura.exists({ _id: evento.assinatura, revisao: evento.revisaoAnterior + 1, status })) throw erroContexto(409, 'A assinatura exige reconciliação administrativa.');
  await EventoAssinatura.updateOne({ _id: evento._id }, { $set: { aplicado: true } });
}

export async function reconciliarEventos(id) {
  const periodos = await PeriodoAssinatura.find({ assinatura: id, aplicado: false }).select('+pagamento.responsavel').sort({ revisaoAnterior: 1 }).limit(50);
  for (const periodo of periodos) {
    let evento = await EventoAssinatura.findOne({ barbearia: periodo.barbearia, referencia: periodo.pagamento.referencia });
    if (!evento) evento = await EventoAssinatura.create({ assinatura: id, barbearia: periodo.barbearia, referencia: periodo.pagamento.referencia, acao: periodo.acao, justificativa: 'Pagamento manual integral confirmado.', responsavel: periodo.pagamento.responsavel, revisaoAnterior: periodo.revisaoAnterior, periodo: periodo._id });
    if (String(evento.periodo) !== String(periodo._id)) throw erroContexto(409, 'Referência inconsistente; solicite revisão administrativa.');
    await aplicarEvento(evento);
    await PeriodoAssinatura.updateOne({ _id: periodo._id }, { $set: { aplicado: true } });
  }
  const eventos = await EventoAssinatura.find({ assinatura: id, aplicado: false }).sort({ revisaoAnterior: 1 }).limit(50);
  for (const evento of eventos) await aplicarEvento(evento);
}

export async function solicitarCancelamento(usuario, unidade, id) {
  return comTravaAgenda(async () => {
    const assinatura = await assinaturaAutorizada(usuario, unidade, id);
    if (usuario.perfil !== 'cliente') throw erroContexto(403, 'Esta ação é pessoal do cliente.');
    if (assinatura.status === 'cancelada') return assinatura;
    return await Assinatura.findOneAndUpdate({ _id: assinatura._id, cancelamentoSolicitadoEm: null }, { $set: { cancelamentoSolicitadoEm: new Date() } }, { returnDocument: 'after' }) ?? assinatura;
  });
}

export async function alterarAssinatura(usuario, unidade, id, body) {
  somenteCampos(body, ['acao', 'referencia', 'justificativa', 'revisao']); referenciaValida(body.referencia);
  if (!['suspender', 'reativar', 'cancelar'].includes(body.acao) || typeof body.justificativa !== 'string' || body.justificativa.trim().length < 5 || body.justificativa.length > 500 || !Number.isInteger(body.revisao)) throw erroContexto(400, 'Informe ação, revisão e justificativa válida.');
  return comTravaAgenda(async () => {
    await assinaturaAutorizada(usuario, unidade, id, true);
    await reconciliarEventos(id);
    const existente = await EventoAssinatura.findOne({ barbearia: unidade, referencia: body.referencia });
    if (existente) {
      if (String(existente.assinatura) !== id || existente.acao !== body.acao || existente.justificativa !== body.justificativa.trim()) throw erroContexto(409, 'Referência já utilizada.');
      return Assinatura.findById(id);
    }
    const assinatura = await Assinatura.findById(id);
    if (assinatura.revisao !== body.revisao) throw erroContexto(409, 'Assinatura alterada. Atualize antes de continuar.');
    const permitidas = { pendente: ['cancelar'], ativa: ['suspender', 'cancelar'], suspensa: ['reativar', 'cancelar'], cancelada: [] };
    if (!permitidas[assinatura.status].includes(body.acao)) throw erroContexto(422, 'Transição de assinatura inválida.');
    if (body.acao === 'reativar' && !await PeriodoAssinatura.exists({ assinatura: id, inicio: { $lte: new Date() }, fim: { $gt: new Date() } })) throw erroContexto(422, 'Não há período pago vigente para reativar.');
    const evento = await EventoAssinatura.create({ assinatura: id, barbearia: unidade, referencia: body.referencia, acao: body.acao, justificativa: body.justificativa.trim(), revisaoAnterior: assinatura.revisao, responsavel: usuario.email });
    await aplicarEvento(evento);
    return Assinatura.findById(id);
  });
}

// Serviço de domínio para confirmação. Um futuro adaptador de provedor deve
// autenticar o evento e validar valores antes de chamar um fluxo equivalente.
export async function confirmarPagamentoManual(usuario, unidade, id, body) {
  somenteCampos(body, ['referencia', 'valorCentavos', 'metodo', 'dataPagamento', 'inicio', 'revisao']); referenciaValida(body.referencia);
  if (!Number.isSafeInteger(body.valorCentavos) || !Number.isInteger(body.revisao) || !['dinheiro', 'pix_presencial', 'cartao_presencial', 'outro'].includes(body.metodo) || typeof body.dataPagamento !== 'string' || !/T.*(Z|[+-]\d{2}:\d{2})$/.test(body.dataPagamento) || !Number.isFinite(Date.parse(body.dataPagamento)) || Date.parse(body.dataPagamento) > Date.now()) throw erroContexto(400, 'Dados do pagamento inválidos.');
  return comTravaAgenda(async () => {
    await assinaturaAutorizada(usuario, unidade, id, true);
    await reconciliarEventos(id);
    const assinatura = await Assinatura.findById(id);
    let periodo = await PeriodoAssinatura.findOne({ barbearia: unidade, 'pagamento.referencia': body.referencia });
    if (periodo && (String(periodo.assinatura) !== id || periodo.pagamento.valorConfirmado !== body.valorCentavos || periodo.pagamento.metodo !== body.metodo || periodo.dataInicial !== body.inicio || periodo.pagamento.data.toISOString() !== new Date(body.dataPagamento).toISOString())) throw erroContexto(409, 'Referência de pagamento já utilizada.');
    let evento = await EventoAssinatura.findOne({ barbearia: unidade, referencia: body.referencia });
    if (evento && (!periodo || String(evento.periodo) !== String(periodo._id))) throw erroContexto(409, 'Referência já utilizada por outra operação.');
    if (!periodo) {
      if (!['pendente', 'ativa'].includes(assinatura.status)) throw erroContexto(422, 'Assinatura suspensa ou cancelada não pode receber um novo período.');
      if (assinatura.revisao !== body.revisao) throw erroContexto(409, 'Assinatura alterada. Atualize antes de pagar.');
      if (body.valorCentavos !== assinatura.precoCentavos) throw erroContexto(422, 'Confirme exatamente o valor contratado. Pagamentos parciais ou excedentes não são aceitos.');
      const ultimo = await PeriodoAssinatura.findOne({ assinatura: id }).sort({ fim: -1 });
      const hoje = partesLocais(new Date(), assinatura.timezone).data;
      // Sem início arbitrário ou cobrança retroativa. Renovação inicia no vencimento,
      // ou hoje quando houve uma interrupção; conserva o dia âncora sem deriva.
      const inicioPermitido = ultimo && ultimo.dataFinalExclusiva >= hoje ? ultimo.dataFinalExclusiva : hoje;
      if (body.inicio !== inicioPermitido) throw erroContexto(422, `O próximo período deve começar em ${inicioPermitido}.`);
      const datas = periodoMensal(body.inicio, assinatura.timezone, ultimo?.diaAncora);
      if (await PeriodoAssinatura.exists({ assinatura: id, inicio: { $lt: datas.fim }, fim: { $gt: datas.inicio } })) throw erroContexto(409, 'Este período já está pago.');
      periodo = await PeriodoAssinatura.create({ assinatura: id, revisaoAnterior: assinatura.revisao, acao: assinatura.status === 'pendente' ? 'ativar' : 'renovar', cliente: assinatura.cliente, barbearia: unidade, ...datas, beneficios: assinatura.beneficios, pagamento: { valorEsperado: assinatura.precoCentavos, valorConfirmado: body.valorCentavos, data: new Date(body.dataPagamento), metodo: body.metodo, responsavel: usuario.email, referencia: body.referencia } });
    }
    await reconciliarEventos(id);
    return PeriodoAssinatura.findById(periodo._id);
  });
}
