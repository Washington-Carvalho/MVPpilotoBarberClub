import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { Barbeiro, BarbeiroPayload, BarbeariaResumo } from '../models/barbeiro.model';
@Injectable({ providedIn: 'root' })
export class BarbeiroService {
  private readonly url = 'http://localhost:3000/api/barbeiros';
  constructor(private readonly http: HttpClient) {}
  listar(): Observable<Barbeiro[]> { return this.http.get<Barbeiro[]>(this.url); }
  vincularGestor(id: string) { return this.http.put<{ mensagem: string }>(`${this.url}/${encodeURIComponent(id)}/vinculo-gestor`, {}); }
  listarBarbearias(): Observable<BarbeariaResumo[]> { return this.http.get<BarbeariaResumo[]>(`${this.url}/barbearias`); }
  buscarPorId(id: string): Observable<Barbeiro> { return this.http.get<Barbeiro>(`${this.url}/${id}`); }
  criar(dados: BarbeiroPayload): Observable<Barbeiro> { return this.http.post<Barbeiro>(this.url, dados); }
  atualizar(id: string, dados: BarbeiroPayload): Observable<Barbeiro> { return this.http.put<Barbeiro>(`${this.url}/${id}`, dados); }
  excluir(id: string): Observable<{ mensagem: string }> { return this.http.delete<{ mensagem: string }>(`${this.url}/${id}`); }
}
