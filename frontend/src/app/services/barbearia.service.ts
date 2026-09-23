import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Barbearia, BarbeariaEdicao } from '../models/barbearia.model';

@Injectable({ providedIn: 'root' })
export class BarbeariaService {
  private readonly http = inject(HttpClient);
  private readonly url = 'http://localhost:3000/api/barbearias';

  listarMinhas() { return this.http.get<Barbearia[]>(this.url); }
  atualizar(id: string, dados: BarbeariaEdicao) {
    return this.http.put<Barbearia>(`${this.url}/${id}`, dados);
  }
}
