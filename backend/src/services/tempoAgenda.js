import { erroContexto } from './contextoAgendamento.js';

const formatadores = new Map();
export function partesLocais(instante, timezone) {
  if (!formatadores.has(timezone)) {
    try {
      formatadores.set(timezone, new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }));
    } catch { throw erroContexto(400, 'O fuso horário da unidade precisa ser revisado pelo gestor.'); }
  }
  const p = Object.fromEntries(formatadores.get(timezone).formatToParts(new Date(instante)).map(x => [x.type, x.value]));
  return { data: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}`, segundo: Number(p.second) };
}

export function validarData(data) {
  if (typeof data !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data) || !Number.isFinite(Date.parse(`${data}T00:00:00Z`)) || new Date(`${data}T00:00:00Z`).toISOString().slice(0, 10) !== data) {
    throw erroContexto(400, 'Informe uma data válida.');
  }
}

// Obtém todos os instantes de uma hora civil. Horas inexistentes no DST retornam
// vazio; horas repetidas retornam dois instantes distintos, sem depender do TZ do servidor.
export function instantesLocais(data, hora, timezone) {
  validarData(data);
  const nominal = Date.parse(`${data}T${hora}:00Z`);
  const offsets = new Set();
  for (let h = -36; h <= 36; h += 6) {
    const instante = nominal + h * 3600000;
    const local = partesLocais(instante, timezone);
    offsets.add(Date.parse(`${local.data}T${local.hora}:00Z`) - instante);
  }
  return [...offsets].map(offset => new Date(nominal - offset)).filter(d => {
    const p = partesLocais(d, timezone);
    return p.data === data && p.hora === hora;
  }).sort((a, b) => a - b);
}

export function expedienteDaData(unidade, data) {
  validarData(data);
  // Defaults iguais ao schema para documentos antigos, sem gravar/backfill.
  const timezone = unidade.timezone ?? 'America/Sao_Paulo';
  const dias = unidade.diasFuncionamento ?? [1, 2, 3, 4, 5, 6];
  const abertura = unidade.horarioAbertura ?? '09:00';
  const fechamento = unidade.horarioFechamento ?? '18:00';
  if (!dias.includes(new Date(`${data}T12:00:00Z`).getUTCDay())) throw erroContexto(422, 'Esta unidade não funciona nesta data.');
  const inicio = instantesLocais(data, abertura, timezone)[0];
  const fim = instantesLocais(data, fechamento, timezone).at(-1);
  if (!inicio || !fim || inicio >= fim) throw erroContexto(422, 'O expediente desta data precisa ser revisado pelo gestor.');
  return { inicio, fim, timezone, abertura, fechamento };
}

export function validarExpediente(unidade, dataHora, duracao, agora = Date.now()) {
  const inicio = new Date(dataHora);
  if (!Number.isFinite(inicio.getTime()) || inicio.getTime() % 60000 !== 0) throw erroContexto(400, 'Informe um horário válido, sem segundos.');
  if (!Number.isInteger(duracao) || duracao < 1 || duracao > 1440) throw erroContexto(400, 'A duração do serviço não é compatível com o expediente.');
  const timezone = unidade.timezone ?? 'America/Sao_Paulo';
  const expediente = expedienteDaData(unidade, partesLocais(inicio, timezone).data);
  const fim = new Date(inicio.getTime() + duracao * 60000);
  if (inicio < expediente.inicio || fim > expediente.fim) throw erroContexto(422, 'O atendimento deve começar e terminar dentro do expediente da unidade.');
  if (inicio.getTime() < agora + 3600000) throw erroContexto(422, 'Escolha um horário com pelo menos uma hora de antecedência.');
  return { inicio, fim, timezone };
}

export function gerarHorarios(unidade, data, duracao, agora = Date.now()) {
  if (!Number.isInteger(duracao) || duracao < 1 || duracao > 1440) throw erroContexto(400, 'A duração do serviço não é compatível com o expediente.');
  const expediente = expedienteDaData(unidade, data);
  const minutos = hora => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3));
  const horarios = [];
  for (let min = minutos(expediente.abertura); min < minutos(expediente.fechamento); min += 30) {
    const hora = `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
    for (const instante of instantesLocais(data, hora, expediente.timezone)) {
      if (instante.getTime() >= agora + 3600000 && instante.getTime() + duracao * 60000 <= expediente.fim.getTime()) horarios.push(instante.toISOString());
    }
  }
  return horarios.sort();
}
