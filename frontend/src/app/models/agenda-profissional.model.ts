import { StatusAgendamento } from './agendamento.model';

export interface VinculoProfissional {
  profissional: { _id: string; nome: string };
  unidade: { _id: string; nome: string; timezone: string };
}
export interface AtendimentoProfissional {
  _id: string;
  cliente: { _id: string; nome: string; telefone?: string } | null;
  servico: { _id: string; nome: string; duracao: number } | null;
  barbearia: { _id: string; nome: string; timezone?: string } | null;
  dataHora: string;
  timezone?: string | null;
  duracaoMinutos?: number | null;
  status: StatusAgendamento;
  observacoes?: string;
  iniciadoEm?: string | null;
  concluidoEm?: string | null;
  remarcadoEm?: string | null;
  dataAnterior?: string | null;
}
export interface AgendaProfissional extends VinculoProfissional {
  hoje: string;
  data: string;
  pagina: number;
  limite: number;
  temProxima: boolean;
  agendamentos: AtendimentoProfissional[];
  proximo: AtendimentoProfissional | null;
  emAtendimento: AtendimentoProfissional | null;
}
export const rotulosAtendimento: Record<StatusAgendamento, string> = {
  agendado: 'Agendado', confirmado: 'Confirmado', em_atendimento: 'Em atendimento', concluido: 'Concluído', cancelado: 'Cancelado'
};
