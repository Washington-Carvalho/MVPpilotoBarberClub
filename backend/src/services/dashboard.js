import { Barbearia } from '../models/Barbearia.js';
import { Agendamento } from '../models/Agendamento.js';
import { Assinatura } from '../models/Assinatura.js';
import { PeriodoAssinatura } from '../models/PeriodoAssinatura.js';
import { MovimentoFidelidade } from '../models/MovimentoFidelidade.js';
import { filtroUnidades } from './autorizacaoUnidade.js';
import { erroContexto, validarIdContexto } from './contextoAgendamento.js';
import { partesLocais, validarData } from './tempoAgenda.js';
import { intervaloDia } from './agendaProfissional.js';

export const STATUS_DASHBOARD = ['agendado', 'confirmado', 'em_atendimento', 'concluido', 'cancelado'];
const deslocar = (data, dias) => new Date(Date.parse(`${data}T12:00:00Z`) + dias * 86400000).toISOString().slice(0, 10);

export function periodoDashboard(query, timezone, agora) {
  const periodo = query.periodo ?? 'mes';
  if (!['hoje', '7dias', '30dias', 'mes', 'personalizado'].includes(periodo)) throw erroContexto(400, 'Período inválido.');
  let fim = partesLocais(agora, timezone).data, inicio = fim;
  if (periodo === 'personalizado') {
    validarData(query.inicio); validarData(query.fim);
    inicio = query.inicio; fim = query.fim;
  } else {
    if (query.inicio !== undefined || query.fim !== undefined) throw erroContexto(400, 'Datas explícitas exigem período personalizado.');
    if (periodo === '7dias') inicio = deslocar(fim, -6);
    if (periodo === '30dias') inicio = deslocar(fim, -29);
    if (periodo === 'mes') inicio = `${fim.slice(0, 7)}-01`;
  }
  const dias = (Date.parse(fim) - Date.parse(inicio)) / 86400000 + 1;
  if (dias < 1 || dias > 92) throw erroContexto(400, 'Consulte de 1 a 92 dias.');
  return { inicio, fim, inicioUTC: intervaloDia(inicio, timezone).inicio, fimUTC: intervaloDia(fim, timezone).fim,
    datas: Array.from({ length: dias }, (_, i) => deslocar(inicio, i)) };
}

export async function consultarDashboard(usuario, query = {}, agora = new Date()) {
  if (usuario?.perfil !== 'admin') throw erroContexto(403, 'Dashboard disponível apenas para gestores.');
  if (Object.keys(query).some(k => !['unidade', 'periodo', 'inicio', 'fim'].includes(k))) throw erroContexto(400, 'Filtro inválido.');
  if (query.unidade !== undefined && query.unidade !== 'todas') validarIdContexto(query.unidade, 'a unidade');
  // Valida entrada mesmo quando o gestor ainda não tem unidades.
  periodoDashboard(query, 'America/Sao_Paulo', agora);
  const unidades = await Barbearia.find(filtroUnidades(usuario)).select('_id nome timezone').sort({ nome: 1 }).limit(101);
  if (unidades.length > 100) throw erroContexto(422, 'O dashboard suporta até 100 unidades por gestor.');
  const selecionadas = !query.unidade || query.unidade === 'todas' ? unidades : unidades.filter(u => String(u._id) === query.unidade);
  if (query.unidade && query.unidade !== 'todas' && !selecionadas.length) throw erroContexto(404, 'Unidade não encontrada.');
  const intervalos = selecionadas.map(u => ({ unidade: u._id, nome: u.nome, timezone: u.timezone ?? 'America/Sao_Paulo',
    ...periodoDashboard(query, u.timezone ?? 'America/Sao_Paulo', agora) }));
  const filtroTemporal = campo => intervalos.length ? { $or: intervalos.map(i => ({ barbearia: i.unidade, [campo]: { $gte: i.inicioUTC, $lt: i.fimUTC } })) } : { barbearia: { $in: [] } };
  const timezone = { $switch: { branches: intervalos.map(i => ({ case: { $eq: ['$barbearia', i.unidade] }, then: i.timezone })), default: 'UTC' } };
  const ids = selecionadas.map(u => u._id);
  const [agenda, assinaturas, resgates] = await Promise.all([
    Agendamento.aggregate([
      { $match: { ...filtroTemporal('dataHora'), status: { $in: STATUS_DASHBOARD } } },
      { $facet: {
        status: [{ $group: { _id: '$status', total: { $sum: 1 } } }],
        clientes: [{ $match: { status: 'concluido', cliente: { $ne: null } } }, { $group: { _id: '$cliente' } }, { $count: 'total' }],
        dias: [{ $match: { status: 'concluido' } }, { $group: { _id: { $dateToString: { date: '$dataHora', format: '%Y-%m-%d', timezone: intervalos.length ? timezone : 'UTC' } }, total: { $sum: 1 } } }]
      } }
    ]).option({ maxTimeMS: 5000 }),
    Assinatura.aggregate([
      { $match: { barbearia: { $in: ids }, status: { $in: ['ativa', 'pendente'] } } },
      { $lookup: { from: PeriodoAssinatura.collection.name, let: { assinatura: '$_id' }, pipeline: [
        { $match: { aplicado: true, inicio: { $lte: agora }, fim: { $gt: agora }, $expr: { $eq: ['$assinatura', '$$assinatura'] } } },
        { $limit: 1 }, { $project: { _id: 1 } }
      ], as: 'vigente' } },
      { $match: { $or: [{ status: 'pendente' }, { status: 'ativa', 'vigente.0': { $exists: true } }] } },
      { $group: { _id: '$status', total: { $sum: 1 } } }
    ]).option({ maxTimeMS: 5000 }),
    MovimentoFidelidade.aggregate([{ $match: { ...filtroTemporal('data'), tipo: 'resgate' } }, { $count: 'total' }]).option({ maxTimeMS: 5000 })
  ]);
  const porStatus = Object.fromEntries(STATUS_DASHBOARD.map(s => [s, agenda[0]?.status.find(x => x._id === s)?.total ?? 0]));
  const datas = [...new Set(intervalos.flatMap(i => i.datas))].sort();
  return {
    atualizadoEm: agora, unidade: query.unidade ?? 'todas', periodo: query.periodo ?? 'mes',
    unidades: unidades.map(u => ({ _id: u._id, nome: u.nome })),
    intervalos: intervalos.map(({ datas, ...i }) => i),
    agendamentos: { total: Object.values(porStatus).reduce((s, n) => s + n, 0), porStatus },
    clientesAtendidos: agenda[0]?.clientes[0]?.total ?? 0,
    assinaturas: { ativas: assinaturas.find(x => x._id === 'ativa')?.total ?? 0, pendentes: assinaturas.find(x => x._id === 'pendente')?.total ?? 0 },
    recompensasResgatadas: resgates[0]?.total ?? 0,
    concluidosPorDia: datas.map(data => ({ data, total: agenda[0]?.dias.find(x => x._id === data)?.total ?? 0 }))
  };
}
