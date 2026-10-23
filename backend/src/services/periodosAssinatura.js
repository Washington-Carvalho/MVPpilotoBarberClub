import { instantesLocais, validarData } from './tempoAgenda.js';
import { erroContexto } from './contextoAgendamento.js';

export function proximoMes(data, diaAncora = Number(data.slice(8))) {
  validarData(data);
  if (!Number.isInteger(diaAncora) || diaAncora < 1 || diaAncora > 31) throw erroContexto(400, 'Dia de referência inválido.');
  const [ano, mes] = data.split('-').map(Number);
  const proximo = new Date(Date.UTC(ano, mes, 1));
  const ultimo = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
  return `${proximo.toISOString().slice(0, 7)}-${String(Math.min(diaAncora, ultimo)).padStart(2, '0')}`;
}

function inicioCivil(data, timezone) {
  // Primeiro instante válido da data: cobre zonas com salto à meia-noite.
  for (let minuto = 0; minuto < 1440; minuto++) {
    const hora = `${String(Math.floor(minuto / 60)).padStart(2, '0')}:${String(minuto % 60).padStart(2, '0')}`;
    const instante = instantesLocais(data, hora, timezone)[0];
    if (instante) return instante;
  }
  throw erroContexto(422, 'Esta data não existe no fuso da unidade.');
}

export function periodoMensal(dataInicial, timezone, diaAncora = Number(dataInicial.slice(8))) {
  validarData(dataInicial);
  const dataFinalExclusiva = proximoMes(dataInicial, diaAncora);
  return { dataInicial, dataFinalExclusiva, diaAncora, timezone, inicio: inicioCivil(dataInicial, timezone), fim: inicioCivil(dataFinalExclusiva, timezone) };
}
