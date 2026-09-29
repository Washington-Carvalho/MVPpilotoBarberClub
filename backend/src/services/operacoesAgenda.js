import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { Agendamento } from '../models/Agendamento.js';
import { Barbeiro } from '../models/Barbeiro.js';
import { Barbearia } from '../models/Barbearia.js';
import { Cliente } from '../models/Cliente.js';
import { Servico } from '../models/Servico.js';
import { contextoAgendamento, erroContexto, unidadeAtiva, validarIdContexto } from './contextoAgendamento.js';
import { filtroUnidades } from './autorizacaoUnidade.js';
import { comTravaAgenda } from './travaAgenda.js';
import { consultarOcupados, conflitoDoIntervalo, liberarIntervalo, reservarIntervalo, STATUS_ATIVOS } from './disponibilidadeAgenda.js';
import { validarExpediente } from './tempoAgenda.js';

export const popularAgenda = [
  { path: 'cliente', select: 'nome telefone' }, { path: 'barbeiro', select: 'nome especialidades' },
  { path: 'servico', select: 'nome preco duracao' }, { path: 'barbearia', select: 'nome endereco numero bairro cidade estado timezone' }
];

export async function agendamentoAutorizado(id, usuario, cliente) {
  validarIdContexto(id, 'o agendamento');
  const atual = await Agendamento.findById(id);
  if (!atual) throw erroContexto(404, 'Agendamento não encontrado.');
  if (usuario.perfil === 'cliente') {
    if (!cliente || String(atual.cliente) !== String(cliente)) throw erroContexto(404, 'Agendamento não encontrado.');
  } else if (usuario.perfil === 'barbeiro') {
    const profissional = await Barbeiro.findOne({ _id: atual.barbeiro, email: usuario.email, ativo: true });
    if (!profissional) throw erroContexto(404, 'Atendimento não encontrado.');
  } else if (['admin', 'recepcao'].includes(usuario.perfil)) {
    // Vínculo atual permite autorizar o legado, mas não inventa sua unidade histórica.
    const unidade = atual.barbearia ?? (await Barbeiro.findById(atual.barbeiro).select('barbearia'))?.barbearia;
    if (!unidade || !await Barbearia.exists({ ...filtroUnidades(usuario), _id: unidade })) throw erroContexto(404, 'Agendamento não encontrado ou não autorizado.');
  } else throw erroContexto(403, 'Seu perfil não possui permissão para esta ação.');
  return atual;
}

export function validarRemarcavel(atual) {
  if (!STATUS_ATIVOS.includes(atual.status) || new Date(atual.dataHora).getTime() < Date.now() + 7200000) throw erroContexto(422, 'A remarcação é permitida até duas horas antes de um atendimento ativo.');
}

export async function prepararReserva({ usuario, cliente, barbearia, barbeiro, servico, dataHora, ignorarId }) {
  validarIdContexto(servico, 'o serviço');
  if (!(dataHora instanceof Date) && (typeof dataHora !== 'string' || !/T.*(Z|[+-]\d{2}:\d{2})$/.test(dataHora))) throw erroContexto(400, 'Informe data e hora com fuso.');
  const contexto = await contextoAgendamento({ usuario, barbearia, barbeiro });
  const unidade = await unidadeAtiva(String(contexto.barbearia));
  const s = await Servico.findOne({ _id: servico, ativo: true });
  if (!s) throw erroContexto(400, 'Serviço não encontrado ou inativo.');
  const tempo = validarExpediente(unidade, dataHora, s.duracao);
  const existentes = await consultarOcupados({ barbeiro: contexto.barbeiro, cliente, inicio: tempo.inicio, fim: tempo.fim, ignorarId });
  const conflito = conflitoDoIntervalo(existentes, { barbeiro: contexto.barbeiro, cliente, dataHora, duracao: s.duracao });
  if (conflito) throw erroContexto(409, conflito);
  return { ...contexto, cliente, servico: s._id, dataHora: tempo.inicio, fimHora: tempo.fim, duracaoMinutos: s.duracao, precoRegistrado: s.preco, timezone: tempo.timezone };
}

// Chamado somente sob a trava. Reserva nova + gravação + retirada da reserva antiga.
// O marcador permite distinguir uma resposta de rede perdida de uma escrita rejeitada.
export async function persistirReserva(dados, atual, usuario) {
  const id = atual?._id ?? new mongoose.Types.ObjectId();
  const operacaoAgenda = randomUUID();
  const ativo = STATUS_ATIVOS.includes(dados.status);
  const reserva = ativo ? await reservarIntervalo({ agendamento: id, barbeiro: dados.barbeiro, dataHora: dados.dataHora, duracao: dados.duracaoMinutos }) : null;
  const evento = { status: dados.status, autor: usuario.email, acao: atual ? 'remarcado' : 'criado', ...(atual ? { dataAnterior: atual.dataHora, barbeariaAnterior: atual.barbearia, barbeiroAnterior: atual.barbeiro, servicoAnterior: atual.servico } : {}) };
  let item;
  try {
    if (atual) {
      item = await Agendamento.findOneAndUpdate({ _id: id, updatedAt: atual.updatedAt ?? { $exists: false } }, { $set: { ...dados, operacaoAgenda }, $push: { historico: evento } }, { returnDocument: 'after', runValidators: true });
      if (!item) throw erroContexto(409, 'O agendamento foi alterado. Recarregue a agenda.');
    } else item = await Agendamento.create({ _id: id, ...dados, operacaoAgenda, historico: [evento] });
  } catch (erro) {
    // Erros conhecidos não persistiram; erros de rede podem ter sido confirmados.
    if (!erro.contextoAgendamento && erro.name !== 'ValidationError') {
      try { item = await Agendamento.findById(id).select('+operacaoAgenda'); }
      catch { erro.manterTrava = true; throw erro; }
      // Uma leitura sem o marcador não prova que uma escrita com resposta
      // perdida não chegará depois. Compensa, mas mantém a exclusão global.
      if (item?.operacaoAgenda !== operacaoAgenda) erro.manterTrava = true;
    }
    if (item?.operacaoAgenda !== operacaoAgenda) {
      if (reserva) await reserva.desfazer();
      erro.agendaConsistente = true;
      throw erro;
    }
  }
  if (reserva) await reserva.confirmar(); else await liberarIntervalo(id);
  return item;
}

export async function salvarAgendamento({ usuario, cliente, body, id }) {
  return comTravaAgenda(async () => {
    const atual = id ? await agendamentoAutorizado(id, usuario, cliente) : null;
    if (atual && !STATUS_ATIVOS.includes(atual.status)) throw erroContexto(400, 'Um atendimento encerrado não pode ser remarcado.');
    if (atual && body.versao !== undefined && body.versao !== new Date(atual.updatedAt).toISOString()) throw erroContexto(409, 'O agendamento foi alterado. Recarregue a agenda.');
    if (atual && usuario.perfil === 'cliente') {
      validarRemarcavel(atual);
      if (typeof body.versao !== 'string' || body.versao !== new Date(atual.updatedAt).toISOString()) throw erroContexto(409, 'O agendamento foi alterado. Recarregue a agenda.');
    }
    if (usuario.perfil !== 'cliente' && !await Cliente.exists({ _id: cliente, ativo: true })) throw erroContexto(400, 'Cliente não encontrado ou inativo.');
    const dados = await prepararReserva({ usuario, cliente, ...body, ignorarId: id });
    return persistirReserva({ ...dados, status: body.status ?? atual?.status ?? 'agendado', observacoes: body.observacoes ?? atual?.observacoes ?? '' }, atual, usuario);
  });
}

export async function mudarStatus({ usuario, cliente, id, status, observacoes }) {
  return comTravaAgenda(async () => {
    const atual = await agendamentoAutorizado(id, usuario, cliente);
    const transicoes = { agendado: ['confirmado', 'cancelado'], confirmado: ['concluido', 'cancelado'], concluido: [], cancelado: [] };
    if (status !== undefined && !transicoes[atual.status]?.includes(status)) throw erroContexto(400, 'Esta alteração de status não é permitida.');
    if (usuario.perfil === 'cliente' && (status !== 'cancelado' || new Date(atual.dataHora).getTime() < Date.now() + 7200000)) throw erroContexto(400, 'Este agendamento não pode mais ser cancelado online.');
    const novo = await Agendamento.findOneAndUpdate({ _id: atual._id, status: atual.status, updatedAt: atual.updatedAt ?? { $exists: false } }, {
      $set: { ...(status ? { status } : {}), ...(observacoes !== undefined ? { observacoes } : {}) },
      ...(status ? { $push: { historico: { status, autor: usuario.email, acao: 'status' } } } : {})
    }, { returnDocument: 'after', runValidators: true });
    if (!novo) throw erroContexto(409, 'O agendamento foi alterado. Recarregue a agenda.');
    if (!STATUS_ATIVOS.includes(novo.status)) await liberarIntervalo(atual._id);
    return novo;
  });
}
