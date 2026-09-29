import { erroContexto } from './contextoAgendamento.js';

export function paginacao(query) {
  const pagina = Number(query.pagina ?? 1), limite = Number(query.limite ?? 20);
  if (!Number.isSafeInteger(pagina) || pagina < 1 || !Number.isInteger(limite) || limite < 1 || limite > 50 || !Number.isSafeInteger((pagina - 1) * limite)) {
    throw erroContexto(400, 'Informe uma página e um limite válidos (até 50 registros).');
  }
  return { pagina, limite };
}
