import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

export interface UnidadeFidelidade { _id: string; nome: string; ativo: boolean }
export interface ProgramaFidelidade { versao: number; ativo: boolean; assinaturaGeraPontos?: boolean; nome: string; pontosPorAtendimento: number; pontosParaRecompensa: number; beneficio: string }
export interface MovimentoFidelidade { _id: string; tipo: 'credito' | 'resgate' | 'ajuste'; pontos: number; data: string; descricao: string; programaVersao?: number; cliente?: { _id: string; nome: string } | null }
export interface PaginaFidelidade<T> { itens: T[]; pagina: number; temProxima: boolean }
export interface MinhaFidelidade { unidade: UnidadeFidelidade; programa: ProgramaFidelidade; saldo: number; versaoSaldo: string; extrato: PaginaFidelidade<MovimentoFidelidade> }
export interface ParticipanteFidelidade { _id: string; nome: string; saldo: number; versaoSaldo: string }
export interface ConfiguracaoFidelidade { unidade: UnidadeFidelidade; programa: ProgramaFidelidade; pendentes: number }

export function erroFidelidade(erro: unknown): string {
  if (erro instanceof HttpErrorResponse && erro.status >= 400 && erro.status < 500) {
    const corpo: unknown = erro.error;
    if (corpo && typeof corpo === 'object' && 'mensagem' in corpo && typeof corpo.mensagem === 'string') return corpo.mensagem;
  }
  return 'Não foi possível acessar a fidelidade. Tente novamente.';
}

@Injectable({ providedIn: 'root' })
export class FidelidadeService {
  private readonly http = inject(HttpClient);
  private readonly base = 'http://localhost:3000/api/fidelidade';
  unidades(pagina = 1) { return this.http.get<PaginaFidelidade<UnidadeFidelidade>>(`${this.base}/unidades`, { params: { pagina } }); }
  minha(unidade: string, pagina = 1) { return this.http.get<MinhaFidelidade>(`${this.base}/${unidade}/minha`, { params: { pagina } }); }
  programa(unidade: string) { return this.http.get<ConfiguracaoFidelidade>(`${this.base}/${unidade}/programa`); }
  salvar(unidade: string, dados: ProgramaFidelidade) { return this.http.put<ProgramaFidelidade>(`${this.base}/${unidade}/programa`, dados); }
  participantes(unidade: string, pagina = 1) { return this.http.get<PaginaFidelidade<ParticipanteFidelidade>>(`${this.base}/${unidade}/participantes`, { params: { pagina } }); }
  movimentos(unidade: string, pagina = 1) { return this.http.get<PaginaFidelidade<MovimentoFidelidade>>(`${this.base}/${unidade}/movimentos`, { params: { pagina } }); }
  resgatar(unidade: string, cliente: ParticipanteFidelidade, programaVersao: number) { return this.http.post<{ mensagem: string }>(`${this.base}/${unidade}/resgates`, { cliente: cliente._id, versaoSaldo: cliente.versaoSaldo, programaVersao }); }
  ajustar(unidade: string, dados: { cliente: string; pontos: number; descricao: string; referencia: string }) { return this.http.post<{ mensagem: string }>(`${this.base}/${unidade}/ajustes`, dados); }
  recuperar(unidade: string) { return this.http.post<{ processados: number; falhas: number; restantes: number }>(`${this.base}/${unidade}/recuperar`, {}); }
}
