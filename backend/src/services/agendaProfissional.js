import { profissionalDaSessao } from './autorizacaoUnidade.js';
import { Barbearia } from '../models/Barbearia.js';
import { erroContexto } from './contextoAgendamento.js';
import { instantesLocais, partesLocais, validarData } from './tempoAgenda.js';

export async function contextoProfissional(usuario) {
  const profissional = await profissionalDaSessao(usuario);
  if (!profissional) throw erroContexto(403, 'Sua identidade não possui um vínculo profissional único e ativo em uma unidade autorizada.');
  const unidade = await Barbearia.findOne({ _id: profissional.barbearia, ativo: true }).select('_id nome timezone');
  if (!unidade) throw erroContexto(403, 'A unidade do profissional está indisponível.');
  return { profissional, unidade };
}

export function filtroAgendaPessoal(profissional) {
  // O vínculo atual delimita a agenda; ausência de unidade no legado não inventa vínculo histórico.
  return { barbeiro: profissional._id, $or: [{ barbearia: profissional.barbearia }, { barbearia: null }] };
}

export function validarDonoProfissional(atual, profissional) {
  if (String(atual.barbeiro) !== String(profissional._id) || (atual.barbearia && String(atual.barbearia) !== String(profissional.barbearia))) {
    throw erroContexto(404, 'Atendimento não encontrado na sua agenda.');
  }
}

export function intervaloDia(data, timezone) {
  validarData(data);
  const seguinte = new Date(Date.parse(`${data}T12:00:00Z`) + 86400000).toISOString().slice(0, 10);
  // Alguns fusos adiantam à meia-noite. Procura o primeiro minuto real de cada dia.
  const inicioCivil = dia => {
    for (let minuto = 0; minuto < 1440; minuto++) {
      const hora = `${String(Math.floor(minuto / 60)).padStart(2, '0')}:${String(minuto % 60).padStart(2, '0')}`;
      const inicio = instantesLocais(dia, hora, timezone)[0];
      if (inicio) return inicio;
    }
    throw erroContexto(422, 'Esta data não existe no fuso da unidade.');
  };
  return { inicio: inicioCivil(data), fim: inicioCivil(seguinte) };
}

export const hojeDaUnidade = timezone => partesLocais(new Date(), timezone).data;

export function vinculoPublico({ profissional, unidade }) {
  return { profissional: { _id: profissional._id, nome: profissional.nome }, unidade: { _id: unidade._id, nome: unidade.nome, timezone: unidade.timezone ?? 'America/Sao_Paulo' } };
}

// Apenas dados necessários ao atendimento: sem endereço/e-mail do cliente ou autor de auditoria.
export const popularProfissional = [
  { path: 'cliente', select: 'nome telefone' },
  { path: 'servico', select: 'nome duracao' },
  { path: 'barbearia', select: 'nome timezone' }
];
export const camposProfissional = 'cliente servico barbearia dataHora timezone duracaoMinutos status observacoes iniciadoEm concluidoEm updatedAt historico.acao historico.dataAnterior historico.data';
export function atendimentoPublico(item) {
  const eventos = (item.historico ?? []).filter(h => h.acao === 'remarcado');
  return {
    _id: item._id, cliente: item.cliente, servico: item.servico, barbearia: item.barbearia,
    dataHora: item.dataHora, timezone: item.timezone, duracaoMinutos: item.duracaoMinutos,
    status: item.status, observacoes: item.observacoes, iniciadoEm: item.iniciadoEm, concluidoEm: item.concluidoEm,
    remarcadoEm: eventos.at(-1)?.data ?? null, dataAnterior: eventos.at(-1)?.dataAnterior ?? null
  };
}
