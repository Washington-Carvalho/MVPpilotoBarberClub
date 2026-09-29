import { randomUUID } from 'node:crypto';
import { Agendamento } from '../models/Agendamento.js';
import { ReservaAgenda } from '../models/ReservaAgenda.js';
import { TravaAgenda } from '../models/TravaAgenda.js';
import { STATUS_ATIVOS, minutosDoIntervalo } from './disponibilidadeAgenda.js';

// Executado somente em manutenção, com TODOS os escritores parados.
// Não altera agendamentos nem infere unidade/timezone de registros antigos.
export function planejarReservas(agendamentos) {
  const reservas = [], intervalos = new Map();
  for (const item of agendamentos) {
    if (!STATUS_ATIVOS.includes(item.status)) continue;
    const duracao = item.duracaoMinutos ?? item.servico?.duracao;
    const inicio = new Date(item.dataHora).getTime();
    if (!item._id || !item.cliente || !item.barbeiro || !Number.isFinite(inicio) || !Number.isInteger(duracao) || duracao < 1 || duracao > 1440) {
      throw new Error('Agendamento ativo incompleto: revise os dados antes de recuperar a agenda.');
    }
    const fim = inicio + duracao * 60000;
    for (const chave of [`cliente:${item.cliente}`, `barbeiro:${item.barbeiro}`]) {
      const lista = intervalos.get(chave) ?? [];
      lista.push({ inicio, fim }); intervalos.set(chave, lista);
    }
    reservas.push(...minutosDoIntervalo(item.dataHora, duracao).map(minuto => ({ agendamento: item._id, barbeiro: item.barbeiro, minuto })));
  }
  for (const lista of intervalos.values()) {
    lista.sort((a, b) => a.inicio - b.inicio);
    for (let i = 1; i < lista.length; i++) {
      if (lista[i].inicio < lista[i - 1].fim) throw new Error('Existem agendamentos ativos sobrepostos. A recuperação exige revisão dos dados.');
    }
  }
  // Legados com segundos podem disputar o mesmo minuto mesmo sem sobreposição exata.
  const minutos = new Set();
  for (const reserva of reservas) {
    const chave = `${reserva.barbeiro}:${reserva.minuto.getTime()}`;
    if (minutos.has(chave)) throw new Error('Reservas legadas disputam o mesmo minuto. Revise os dados.');
    minutos.add(chave);
  }
  return reservas;
}

export async function recuperarAgenda({ operacao, confirmarEscritoresParados = false }, modelos = { Agendamento, ReservaAgenda, TravaAgenda }) {
  if (!confirmarEscritoresParados || !operacao) throw new Error('Confirme que a API e outros processos de escrita estão parados e informe a operação inspecionada.');
  const token = randomUUID();
  const trava = await modelos.TravaAgenda.findOneAndUpdate({ _id: 'agenda', operacao }, { $set: { operacao: token, iniciadaEm: new Date() } }, { returnDocument: 'after' });
  if (!trava) throw new Error('A trava mudou ou não existe. Inspecione novamente antes de recuperar.');
  // Qualquer falha mantém a trava. Uma nova inspeção permite retomar após parar
  // também o recuperador anterior. Não há expiração automática nem liberação finally.
  const agendamentos = await modelos.Agendamento.find({ status: { $in: STATUS_ATIVOS } }).populate({ path: 'servico', select: 'duracao' });
  const reservas = planejarReservas(agendamentos);
  await modelos.ReservaAgenda.deleteMany({});
  for (let i = 0; i < reservas.length; i += 1000) {
    await modelos.ReservaAgenda.insertMany(reservas.slice(i, i + 1000).map(r => ({ ...r, operacao: token })), { ordered: true });
  }
  const liberacao = await modelos.TravaAgenda.deleteOne({ _id: 'agenda', operacao: token });
  if (liberacao.deletedCount !== 1) throw new Error('A propriedade da trava mudou. Mantenha a API parada para inspeção.');
  return { agendamentos: agendamentos.length, reservas: reservas.length };
}
