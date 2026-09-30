import { Agendamento } from '../models/Agendamento.js';
import { erroContexto } from '../services/contextoAgendamento.js';
import { paginacao } from '../services/paginacao.js';
import { contextoProfissional, filtroAgendaPessoal, intervaloDia, hojeDaUnidade, vinculoPublico, popularProfissional, camposProfissional, atendimentoPublico } from '../services/agendaProfissional.js';
import { mudarStatus } from '../services/operacoesAgenda.js';

export async function vinculoProfissional(req, res, next) {
  try { res.json(vinculoPublico(await contextoProfissional(req.usuario))); } catch (erro) { next(erro); }
}

export async function agendaProfissional(req, res, next) {
  try {
    if (Object.keys(req.query).some(c => !['data', 'pagina', 'limite'].includes(c))) throw erroContexto(400, 'Consulte sua agenda usando somente data e paginação.');
    const contexto = await contextoProfissional(req.usuario);
    const vinculo = vinculoPublico(contexto);
    const hoje = hojeDaUnidade(vinculo.unidade.timezone), data = req.query.data ?? hoje;
    const { inicio, fim } = intervaloDia(data, vinculo.unidade.timezone);
    const { pagina, limite } = paginacao(req.query);
    const filtro = filtroAgendaPessoal(contexto.profissional);
    const consulta = f => Agendamento.find(f).select(camposProfissional).populate(popularProfissional).sort({ dataHora: 1, _id: 1 });
    const [itens, proximos, emAtendimento] = await Promise.all([
      consulta({ ...filtro, dataHora: { $gte: inicio, $lt: fim } }).skip((pagina - 1) * limite).limit(limite + 1),
      consulta({ ...filtro, status: { $in: ['agendado', 'confirmado'] }, dataHora: { $gte: new Date() } }).limit(1),
      consulta({ ...filtro, status: 'em_atendimento' }).limit(1)
    ]);
    res.json({ ...vinculo, hoje, data, pagina, limite, temProxima: itens.length > limite,
      agendamentos: itens.slice(0, limite).map(atendimentoPublico), proximo: proximos[0] ? atendimentoPublico(proximos[0]) : null,
      emAtendimento: emAtendimento[0] ? atendimentoPublico(emAtendimento[0]) : null });
  } catch (erro) { next(erro); }
}

export async function statusProfissional(req, res, next) {
  try {
    if (!req.body || Object.keys(req.body).some(c => c !== 'status') || !['confirmado', 'em_atendimento', 'concluido', 'cancelado'].includes(req.body.status)) throw erroContexto(400, 'Informe uma alteração de status válida.');
    const item = await mudarStatus({ usuario: req.usuario, id: req.params.id, status: req.body.status, pessoal: true });
    res.json({ _id: item._id, status: item.status, iniciadoEm: item.iniciadoEm, concluidoEm: item.concluidoEm });
  } catch (erro) { next(erro); }
}
