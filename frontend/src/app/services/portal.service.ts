import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, signal } from '@angular/core';
import { catchError, of, tap } from 'rxjs';
import { AgendaProfissional, VinculoProfissional } from '../models/agenda-profissional.model';
import { StatusAgendamento } from '../models/agendamento.model';
import { Agendamento } from '../models/agendamento.model';
import { Barbeiro } from '../models/barbeiro.model';
import { Cliente } from '../models/cliente.model';
import { Servico } from '../models/servico.model';
import { Endereco } from '../models/endereco.model';
import { BarbeariaPublica } from '../models/catalogo.model';
import { CoberturaPlano } from './assinaturas.service';

export type AbaCliente = 'inicio' | 'perfil' | 'agenda' | 'agendar' | 'historico';
export interface ReservaPayload { barbearia: string; barbeiro: string; servico: string; dataHora: string; observacoes: string; assinatura?: string; }
export interface HistoricoCliente { itens: Agendamento[]; pagina: number; limite: number; temProxima: boolean; }
export type ClientePerfil = Pick<Cliente, '_id' | 'nome' | 'telefone' | 'email'> & { favorita: boolean; endereco?: Partial<Endereco> };
export interface AreaCliente { cliente: ClientePerfil; politicaCancelamento: string; servicos: Servico[]; barbeiros: Barbeiro[]; agendamentos: Agendamento[]; pagina?: number; temProxima?: boolean; }
export type AreaBarbeiro = AgendaProfissional;
export interface ProfissionalCatalogo { _id: string; nome: string; especialidades: string; barbearia: string; }

@Injectable({ providedIn: 'root' })
export class PortalService {
  readonly vinculoProfissional = signal<VinculoProfissional | null>(null);
  private readonly url = 'http://localhost:3000/api/portal';
  constructor(private http: HttpClient) {}
  cliente(visao: AbaCliente = 'inicio', pagina = 1) { return this.http.get<AreaCliente>(`${this.url}/cliente`, { params: { visao, pagina } }); }
  historico(pagina = 1) { return this.http.get<HistoricoCliente>(`${this.url}/cliente/historico`, { params: { pagina } }); }
  agendamento(id: string) { return this.http.get<Agendamento>(`${this.url}/cliente/agendamentos/${encodeURIComponent(id)}`); }
  remarcar(id: string, dados: ReservaPayload & { versao: string }) { return this.http.put<Agendamento>(`${this.url}/cliente/agendamentos/${encodeURIComponent(id)}/remarcar`, dados); }
  catalogo() { return this.http.get<{ barbearias: BarbeariaPublica[] }>(`${this.url}/catalogo`); }
  profissionais(barbearia: string) { return this.http.get<ProfissionalCatalogo[]>(`${this.url}/catalogo/${encodeURIComponent(barbearia)}/barbeiros`); }
  atualizarPerfil(d: { nome: string; telefone: string; endereco: Endereco }) { return this.http.put<ClientePerfil>(`${this.url}/cliente/perfil`, d); }
  favorito() { return this.http.post<{ favorita: boolean }>(`${this.url}/cliente/favorito`, {}); }
  horarios(barbearia: string, barbeiro: string, servico: string, data: string, agendamento?: string) {
    let params = new HttpParams().set('barbearia', barbearia).set('barbeiro', barbeiro).set('servico', servico).set('data', data);
    if (agendamento) params = params.set('agendamento', agendamento);
    return this.http.get<string[]>(`${this.url}/cliente/horarios`, { params });
  }
  agendar(d: ReservaPayload) { return this.http.post<Agendamento>(`${this.url}/cliente/agendamentos`, d); }
  cobertura(unidade: string, servico: string, dataHora: string) { return this.http.get<CoberturaPlano>(`http://localhost:3000/api/assinaturas/${unidade}/cobertura`, { params: { servico, dataHora } }); }
  cancelar(id: string) { return this.http.patch(`${this.url}/cliente/agendamentos/${id}/cancelar`, {}); }
  verificarVinculo() {
    return this.http.get<VinculoProfissional>(`${this.url}/profissional/vinculo`).pipe(catchError(() => of(null)), tap(v => this.vinculoProfissional.set(v)));
  }
  barbeiro(data = '', pagina = 1) {
    let params = new HttpParams().set('pagina', pagina);
    if (data) params = params.set('data', data);
    return this.http.get<AreaBarbeiro>(`${this.url}/barbeiro`, { params });
  }
  alterarStatus(id: string, status: StatusAgendamento) { return this.http.patch<{ _id: string; status: StatusAgendamento }>(`${this.url}/barbeiro/agendamentos/${encodeURIComponent(id)}/status`, { status }); }
}
