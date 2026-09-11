import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { Servico, ServicoPayload } from '../models/servico.model';

@Injectable({ providedIn: 'root' })
export class ServicoService {
  private readonly apiUrl = 'http://localhost:3000/api/servicos';

  constructor(private readonly http: HttpClient) {}

  listar(): Observable<Servico[]> { return this.http.get<Servico[]>(this.apiUrl); }
  buscarPorId(id: string): Observable<Servico> { return this.http.get<Servico>(`${this.apiUrl}/${id}`); }
  criar(servico: ServicoPayload): Observable<Servico> { return this.http.post<Servico>(this.apiUrl, servico); }
  atualizar(id: string, servico: ServicoPayload): Observable<Servico> { return this.http.put<Servico>(`${this.apiUrl}/${id}`, servico); }
  excluir(id: string): Observable<{ mensagem: string }> { return this.http.delete<{ mensagem: string }>(`${this.apiUrl}/${id}`); }
}
