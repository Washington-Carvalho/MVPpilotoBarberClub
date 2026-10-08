import { Cliente } from './cliente.model';
import { Barbeiro } from './barbeiro.model';
import { Servico } from './servico.model';
import { BarbeariaPublica } from './catalogo.model';
export type StatusAgendamento = 'agendado' | 'confirmado' | 'em_atendimento' | 'concluido' | 'cancelado';
export interface Agendamento { _id: string; barbearia?: Pick<BarbeariaPublica, '_id' | 'nome' | 'endereco' | 'numero' | 'bairro' | 'cidade' | 'estado' | 'timezone'> | null; cliente: Pick<Cliente, '_id' | 'nome' | 'telefone'>; barbeiro: Pick<Barbeiro, '_id' | 'nome'>; servico: Pick<Servico, '_id' | 'nome' | 'preco' | 'duracao'>; dataHora: string; timezone?: string | null; duracaoMinutos?: number | null; precoRegistrado?: number | null; status: StatusAgendamento; observacoes: string; createdAt: string; updatedAt: string; }
export interface AgendamentoPayload { cliente: string; barbeiro: string; servico: string; dataHora: string; status: StatusAgendamento; observacoes: string; }
