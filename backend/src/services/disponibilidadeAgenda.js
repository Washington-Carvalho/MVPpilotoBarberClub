import crypto from 'node:crypto';
import { Agendamento } from '../models/Agendamento.js';
import { ReservaAgenda } from '../models/ReservaAgenda.js';
import { Servico } from '../models/Servico.js';
import { erroContexto } from './contextoAgendamento.js';

export const MENSAGEM_CONFLITO = 'Este profissional já possui um agendamento neste horário.';
export const MENSAGEM_CONFLITO_CLIENTE = 'Você já possui outro agendamento neste horário.';
export const STATUS_REMARCAVEIS = ['agendado', 'confirmado'];
export const STATUS_ATIVOS = [...STATUS_REMARCAVEIS, 'em_atendimento'];

export function intervalosSobrepostos(inicioA, duracaoA, inicioB, duracaoB) {
  const a = new Date(inicioA).getTime();
  const b = new Date(inicioB).getTime();
  return a < b + duracaoB * 60000 && a + duracaoA * 60000 > b;
}

export async function consultarOcupados({ barbeiro, cliente, inicio, fim, ignorarId = null }) {
  const pessoas = [{ barbeiro }];
  if (cliente) pessoas.push({ cliente });
  const filtro = { $or: pessoas, status: { $in: STATUS_ATIVOS }, dataHora: { $lt: new Date(fim) } };
  if (inicio) filtro.$and = [{ $or: [{ fimHora: { $gt: new Date(inicio) } }, { fimHora: null }] }];
  if (ignorarId) filtro._id = { $ne: ignorarId };
  return Agendamento.find(filtro).populate({ path: 'servico', select: 'duracao' });
}

export function conflitoDoIntervalo(existentes, { dataHora, duracao, barbeiro, cliente }) {
  for (const item of existentes) {
    if (item.status && !STATUS_ATIVOS.includes(item.status)) continue;
    const duracaoExistente = item.duracaoMinutos ?? item.servico?.duracao;
    // Serviço legado removido: não supõe duração zero e permite uma colisão.
    const sobrepoe = duracaoExistente == null || intervalosSobrepostos(dataHora, duracao, item.dataHora, duracaoExistente);
    if (!sobrepoe) continue;
    if (cliente && String(item.cliente) === String(cliente)) return MENSAGEM_CONFLITO_CLIENTE;
    if (!item.barbeiro || String(item.barbeiro) === String(barbeiro)) return MENSAGEM_CONFLITO;
  }
  return null;
}

export async function validarDisponibilidade({ barbeiro, cliente, servico, dataHora, ignorarId = null }) {
  const cadastroServico = await Servico.findById(servico).select('duracao');
  if (!cadastroServico) return { erro: null, duracao: null };
  const existentes = await consultarOcupados({ barbeiro, cliente, inicio: dataHora, fim: new Date(dataHora).getTime() + cadastroServico.duracao * 60000, ignorarId });
  return { erro: conflitoDoIntervalo(existentes, { barbeiro, cliente, dataHora, duracao: cadastroServico.duracao }), duracao: cadastroServico.duracao };
}

export function minutosDoIntervalo(dataHora, duracao) {
  const inicio = new Date(dataHora).getTime();
  const primeiro = Math.floor(inicio / 60000) * 60000;
  const fim = inicio + duracao * 60000;
  const minutos = [];
  for (let minuto = primeiro; minuto < fim; minuto += 60000) minutos.push(new Date(minuto));
  return minutos;
}

export async function reservarIntervalo({ agendamento, barbeiro, dataHora, duracao }) {
  const minutos = minutosDoIntervalo(dataHora, duracao);
  const atuais = await ReservaAgenda.find({ agendamento }).select('barbeiro minuto');
  const chavesAtuais = new Set(
    atuais
      .filter((x) => String(x.barbeiro) === String(barbeiro))
      .map((x) => new Date(x.minuto).getTime())
  );
  const operacao = crypto.randomUUID();
  const novas = minutos
    .filter((minuto) => !chavesAtuais.has(minuto.getTime()))
    .map((minuto) => ({ barbeiro, minuto, agendamento, operacao }));
  try {
    if (novas.length) await ReservaAgenda.insertMany(novas, { ordered: false });
  } catch (erro) {
    await ReservaAgenda.deleteMany({ agendamento, operacao });
    if (erro?.code === 11000 || erro?.writeErrors?.some((x) => x.code === 11000)) {
      throw erroContexto(409, 'Este horário não está mais disponível.');
    }
    throw erro;
  }
  // Não liberar o intervalo anterior antes da persistência do agendamento.
  return { desfazer: () => ReservaAgenda.deleteMany({ agendamento, operacao }), confirmar: () => ReservaAgenda.deleteMany({
    agendamento,
    $or: [{ barbeiro: { $ne: barbeiro } }, { minuto: { $nin: minutos } }]
  }) };
}

export async function liberarIntervalo(agendamento) {
  await ReservaAgenda.deleteMany({ agendamento });
}
