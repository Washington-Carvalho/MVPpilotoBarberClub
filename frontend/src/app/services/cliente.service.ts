import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { Cliente, ClientePayload } from '../models/cliente.model';
@Injectable({ providedIn: 'root' })
export class ClienteService {
  private readonly url = 'http://localhost:3000/api/clientes';
  constructor(private readonly http: HttpClient) {}
  listar(): Observable<Cliente[]> { return this.http.get<Cliente[]>(this.url); }
  buscarPorId(id: string): Observable<Cliente> { return this.http.get<Cliente>(`${this.url}/${id}`); }
  criar(dados: ClientePayload): Observable<Cliente> { return this.http.post<Cliente>(this.url, dados); }
  atualizar(id: string, dados: ClientePayload): Observable<Cliente> { return this.http.put<Cliente>(`${this.url}/${id}`, dados); }
  excluir(id: string): Observable<{ mensagem: string }> { return this.http.delete<{ mensagem: string }>(`${this.url}/${id}`); }
}
