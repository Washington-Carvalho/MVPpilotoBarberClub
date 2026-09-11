import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { Agendamento, AgendamentoPayload } from '../models/agendamento.model';
@Injectable({ providedIn: 'root' })
export class AgendamentoService {
  private readonly url = 'http://localhost:3000/api/agendamentos';
  constructor(private readonly http: HttpClient) {}
  listar(): Observable<Agendamento[]> { return this.http.get<Agendamento[]>(this.url); }
  buscarPorId(id: string): Observable<Agendamento> { return this.http.get<Agendamento>(`${this.url}/${id}`); }
  criar(dados: AgendamentoPayload): Observable<Agendamento> { return this.http.post<Agendamento>(this.url, dados); }
  atualizar(id: string, dados: AgendamentoPayload): Observable<Agendamento> { return this.http.put<Agendamento>(`${this.url}/${id}`, dados); }
  excluir(id: string): Observable<{ mensagem: string }> { return this.http.delete<{ mensagem: string }>(`${this.url}/${id}`); }
}
