import { Cliente } from '../models/Cliente.js';
import { Servico } from '../models/Servico.js';
import { contextoAgendamento, erroContexto, unidadeAtiva, validarIdContexto } from '../services/contextoAgendamento.js';
import { consultarOcupados, conflitoDoIntervalo } from '../services/disponibilidadeAgenda.js';
import { gerarHorarios } from '../services/tempoAgenda.js';
import { agendamentoAutorizado, popularAgenda, salvarAgendamento, validarRemarcavel } from '../services/operacoesAgenda.js';

function responderErro(erro, res, next) {
  if (erro.contextoAgendamento) return res.status(erro.status).json({ mensagem: erro.message });
  next(erro);
}
async function clienteDaSessao(req) {
  const cliente = await Cliente.findOne({ email: req.usuario.email, ativo: true });
  if (!cliente) throw erroContexto(404, 'Perfil de cliente não encontrado.');
  return cliente;
}
function validarEntrada(body, remarcacao) {
  const permitidos = ['barbearia', 'barbeiro', 'servico', 'dataHora', 'observacoes', 'assinatura', ...(remarcacao ? ['versao'] : [])];
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(c => !permitidos.includes(c))) throw erroContexto(400, 'Envie somente os campos permitidos do agendamento.');
  validarIdContexto(body.servico, 'o serviço');
  if (body.assinatura !== undefined) validarIdContexto(body.assinatura, 'a assinatura');
  if (typeof body.dataHora !== 'string' || !/T.*(Z|[+-]\d{2}:\d{2})$/.test(body.dataHora) || !Number.isFinite(Date.parse(body.dataHora)) || (body.observacoes !== undefined && (typeof body.observacoes !== 'string' || body.observacoes.trim().length > 500))) throw erroContexto(400, 'Data ou observações inválidas. Informe data e hora com fuso.');
}
export async function horarios(req, res, next) {
  try {
    const { barbearia, barbeiro, servico, data, agendamento } = req.query;
    validarIdContexto(servico, 'o serviço');
    const contexto = await contextoAgendamento({ barbearia, barbeiro, usuario: req.usuario });
    const unidade = await unidadeAtiva(String(contexto.barbearia));
    const cliente = await clienteDaSessao(req);
    if (agendamento) validarRemarcavel(await agendamentoAutorizado(agendamento, req.usuario, cliente._id));
    const s = await Servico.findOne({ _id: servico, ativo: true });
    if (!s) throw erroContexto(400, 'Serviço não encontrado ou inativo.');
    const candidatos = gerarHorarios(unidade, data, s.duracao);
    if (!candidatos.length) return res.json([]);
    const existentes = await consultarOcupados({ barbeiro: contexto.barbeiro, cliente: cliente._id, inicio: candidatos[0], fim: Date.parse(candidatos.at(-1)) + s.duracao * 60000, ignorarId: agendamento });
    res.json(candidatos.filter(dataHora => !conflitoDoIntervalo(existentes, { barbeiro: contexto.barbeiro, cliente: cliente._id, dataHora, duracao: s.duracao })));
  } catch (erro) { responderErro(erro, res, next); }
}
async function salvar(req, res, next, remarcacao) {
  try {
    validarEntrada(req.body, remarcacao);
    const cliente = await clienteDaSessao(req);
    const item = await salvarAgendamento({ usuario: req.usuario, cliente: cliente._id, body: req.body, id: remarcacao ? req.params.id : undefined });
    res.status(remarcacao ? 200 : 201).json(await item.populate(popularAgenda));
  } catch (erro) { responderErro(erro, res, next); }
}
export const agendar = (req, res, next) => salvar(req, res, next, false);
export const remarcar = (req, res, next) => salvar(req, res, next, true);
export async function detalheAgendamento(req, res, next) {
  try {
    const cliente = await clienteDaSessao(req);
    const item = await agendamentoAutorizado(req.params.id, req.usuario, cliente._id);
    res.json(await item.populate(popularAgenda));
  } catch (erro) { responderErro(erro, res, next); }
}
