import { Cliente } from './cliente.model';
import { Barbeiro } from './barbeiro.model';
import { Servico } from './servico.model';
export type StatusAgendamento = 'agendado' | 'confirmado' | 'concluido' | 'cancelado';
export interface Agendamento { _id: string; cliente: Pick<Cliente, '_id' | 'nome' | 'telefone'>; barbeiro: Pick<Barbeiro, '_id' | 'nome'>; servico: Pick<Servico, '_id' | 'nome' | 'preco' | 'duracao'>; dataHora: string; status: StatusAgendamento; observacoes: string; createdAt: string; updatedAt: string; }
export interface AgendamentoPayload { cliente: string; barbeiro: string; servico: string; dataHora: string; status: StatusAgendamento; observacoes: string; }
