import crypto from 'node:crypto';
import { Agendamento } from '../models/Agendamento.js';
import { ReservaAgenda } from '../models/ReservaAgenda.js';
import { Servico } from '../models/Servico.js';

export const MENSAGEM_CONFLITO = 'Este profissional já possui um agendamento neste horário.';

export function intervalosSobrepostos(inicioA, duracaoA, inicioB, duracaoB) {
  const a = new Date(inicioA).getTime();
  const b = new Date(inicioB).getTime();
  return a < b + duracaoB * 60000 && a + duracaoA * 60000 > b;
}

export async function validarDisponibilidade({ barbeiro, servico, dataHora, ignorarId = null }) {
  const cadastroServico = await Servico.findById(servico).select('duracao');
  if (!cadastroServico) return { erro: null, duracao: null };
  const filtro = { barbeiro, status: { $ne: 'cancelado' } };
  if (ignorarId) filtro._id = { $ne: ignorarId };
  const existentes = await Agendamento.find(filtro).populate({ path: 'servico', select: 'duracao' });
  const conflito = existentes.some((item) => intervalosSobrepostos(
    dataHora,
    cadastroServico.duracao,
    item.dataHora,
    item.servico?.duracao ?? 0
  ));
  return { erro: conflito ? MENSAGEM_CONFLITO : null, duracao: cadastroServico.duracao };
}

function minutosDoIntervalo(dataHora, duracao) {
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
      const conflito = new Error(MENSAGEM_CONFLITO);
      conflito.status = 409;
      throw conflito;
    }
    throw erro;
  }
  await ReservaAgenda.deleteMany({
    agendamento,
    $or: [{ barbeiro: { $ne: barbeiro } }, { minuto: { $nin: minutos } }]
  });
}

export async function liberarIntervalo(agendamento) {
  await ReservaAgenda.deleteMany({ agendamento });
}
