import { randomUUID } from 'node:crypto';
import { TravaAgenda } from '../models/TravaAgenda.js';
import { erroContexto } from './contextoAgendamento.js';

export async function comTravaAgenda(executar) {
  const operacao = randomUUID();
  try { await TravaAgenda.create({ _id: 'agenda', operacao }); }
  catch (erro) {
    if (erro.code === 11000) throw erroContexto(409, 'A agenda está sendo atualizada. Aguarde e tente novamente.');
    throw erro;
  }
  let consistente = true;
  try { return await executar(); }
  catch (erro) {
    // Resultado de escrita desconhecido: mantém bloqueio para inspeção explícita.
    consistente = !erro.manterTrava && (erro.contextoAgendamento || erro.agendaConsistente || erro.name === 'ValidationError');
    throw erro;
  } finally {
    if (consistente) await TravaAgenda.deleteOne({ _id: 'agenda', operacao });
  }
}
