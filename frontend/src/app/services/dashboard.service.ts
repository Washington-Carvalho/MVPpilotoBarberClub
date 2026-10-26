import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
export type PeriodoDashboard = 'hoje' | '7dias' | '30dias' | 'mes';
export type StatusDashboard = 'agendado' | 'confirmado' | 'em_atendimento' | 'concluido' | 'cancelado';
export interface IndicadoresDashboard {
  atualizadoEm: string; unidade: string; periodo: PeriodoDashboard;
  unidades: { _id: string; nome: string }[];
  intervalos: { unidade: string; nome: string; timezone: string; inicio: string; fim: string; inicioUTC: string; fimUTC: string }[];
  agendamentos: { total: number; porStatus: Record<StatusDashboard, number> };
  clientesAtendidos: number;
  assinaturas: { ativas: number; pendentes: number };
  recompensasResgatadas: number;
  concluidosPorDia: { data: string; total: number }[];
}
@Injectable({ providedIn: 'root' })
export class DashboardService {
  private readonly http = inject(HttpClient);
  consultar(unidade: string, periodo: PeriodoDashboard) {
    return this.http.get<IndicadoresDashboard>('http://localhost:3000/api/dashboard', { params: { unidade, periodo } });
  }
}
