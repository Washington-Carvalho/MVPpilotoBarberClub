import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { PaginaFidelidade, UnidadeFidelidade } from './fidelidade.service';

export type PaginaPlanos<T> = PaginaFidelidade<T>;
export interface BeneficioPlano { servico: string; nome: string; quantidade: number; utilizados?: number }
export interface PlanoServico { _id: string; plano: string; versao: number; nome: string; descricao: string; precoCentavos: number; ativo: boolean; beneficios: BeneficioPlano[] }
export interface PlanoEntrada { versao: number; nome: string; descricao: string; precoCentavos: number; ativo: boolean; beneficios: { servico: string; quantidade: number }[] }
export interface AssinaturaCliente { _id: string; nome: string; planoVersao: number; precoCentavos: number; status: 'pendente' | 'ativa' | 'suspensa' | 'cancelada'; statusEfetivo?: string; cliente: string | { _id: string; nome: string }; revisao: number; timezone: string; cancelamentoSolicitadoEm: string | null; beneficios: BeneficioPlano[] }
export interface PeriodoPlano { _id: string; inicio: string; fim: string; dataInicial: string; dataFinalExclusiva: string; aplicado: boolean; pagamento: { valorEsperado: number; valorConfirmado: number; metodo: string; data: string; status: string; origemPagamento: string; referencia: string } }
export interface DetalheAssinatura { assinatura: AssinaturaCliente; statusEfetivo: string; proximoInicio: string; periodo: PeriodoPlano | null; beneficios: BeneficioPlano[] }
export interface ConsumoPlano { _id: string; data: string; servico: { nome: string } | null; geraFidelidade: boolean }
export interface EventoPlano { _id: string; acao: string; justificativa: string; createdAt: string; aplicado: boolean; responsavel?: string }
export interface ServicoDoPlano { _id: string; nome: string; vinculado: boolean }
export interface CoberturaPlano { cobertura: { assinatura: string; periodo: string } | null; nome?: string; mensagem?: string }
export interface PendenciaPlano { _id: string; cliente: { nome: string } | null; servico: { nome: string } | null; cobertura: { estado: string; motivo: string } }
export interface PagamentoManual { referencia: string; valorCentavos: number; metodo: string; dataPagamento: string; inicio: string; revisao: number }

@Injectable({ providedIn: 'root' })
export class AssinaturasService {
  private readonly http = inject(HttpClient);
  private readonly base = 'http://localhost:3000/api/assinaturas';
  unidades(pagina = 1) { return this.http.get<PaginaPlanos<UnidadeFidelidade>>(`${this.base}/unidades`, { params: { pagina } }); }
  planos(u: string, pagina = 1) { return this.http.get<PaginaPlanos<PlanoServico>>(`${this.base}/${u}/planos`, { params: { pagina } }); }
  salvar(u: string, dados: PlanoEntrada, id = '') { return id ? this.http.put<PlanoServico>(`${this.base}/${u}/planos/${id}`, dados) : this.http.post<PlanoServico>(`${this.base}/${u}/planos`, dados); }
  servicos(u: string, pagina = 1) { return this.http.get<PaginaPlanos<ServicoDoPlano>>(`${this.base}/${u}/servicos`, { params: { pagina } }); }
  vincular(u: string, servico: string) { return this.http.post(`${this.base}/${u}/servicos`, { servico }); }
  solicitar(u: string, p: PlanoServico, referencia: string) { return this.http.post<AssinaturaCliente>(`${this.base}/${u}/assinaturas`, { plano: p.plano, versao: p.versao, referencia }); }
  assinaturas(u: string, pagina = 1) { return this.http.get<PaginaPlanos<AssinaturaCliente>>(`${this.base}/${u}/assinaturas`, { params: { pagina } }); }
  detalhe(u: string, id: string) { return this.http.get<DetalheAssinatura>(`${this.base}/${u}/assinaturas/${id}`); }
  periodos(u: string, id: string, pagina = 1) { return this.http.get<PaginaPlanos<PeriodoPlano>>(`${this.base}/${u}/assinaturas/${id}/periodos`, { params: { pagina } }); }
  consumos(u: string, id: string, pagina = 1) { return this.http.get<PaginaPlanos<ConsumoPlano>>(`${this.base}/${u}/assinaturas/${id}/consumos`, { params: { pagina } }); }
  eventos(u: string, id: string, pagina = 1) { return this.http.get<PaginaPlanos<EventoPlano>>(`${this.base}/${u}/assinaturas/${id}/eventos`, { params: { pagina } }); }
  cancelar(u: string, id: string) { return this.http.post<AssinaturaCliente>(`${this.base}/${u}/assinaturas/${id}/cancelamento`, {}); }
  alterar(u: string, id: string, dados: { acao: string; justificativa: string; revisao: number; referencia: string }) { return this.http.post<AssinaturaCliente>(`${this.base}/${u}/assinaturas/${id}/status`, dados); }
  pagar(u: string, id: string, dados: PagamentoManual) { return this.http.post<PeriodoPlano>(`${this.base}/${u}/assinaturas/${id}/pagamentos`, dados); }
  cobertura(u: string, servico: string, dataHora: string) { return this.http.get<CoberturaPlano>(`${this.base}/${u}/cobertura`, { params: { servico, dataHora } }); }
  pendencias(u: string, pagina = 1) { return this.http.get<PaginaPlanos<PendenciaPlano>>(`${this.base}/${u}/pendencias`, { params: { pagina } }); }
  recuperar(u: string) { return this.http.post<{ processados: number; falhas: number }>(`${this.base}/${u}/recuperar`, {}); }
  resolver(u: string, id: string, justificativa: string) { return this.http.post<{ mensagem: string }>(`${this.base}/${u}/pendencias/${id}/resolver`, { justificativa }); }
}

export function erroPlanos(erro: unknown): string {
  if (erro && typeof erro === 'object' && 'status' in erro && typeof erro.status === 'number' && erro.status >= 400 && erro.status < 500 && 'error' in erro && erro.error && typeof erro.error === 'object' && 'mensagem' in erro.error && typeof erro.error.mensagem === 'string') return erro.error.mensagem;
  return 'Não foi possível acessar os planos. Tente novamente.';
}
