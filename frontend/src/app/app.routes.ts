import { Routes } from '@angular/router';
import { ServicosPage } from './pages/servicos/servicos.page';
import { ClientesPage } from './pages/clientes/clientes.page';
import { BarbeirosPage } from './pages/barbeiros/barbeiros.page';
import { AgendamentosPage } from './pages/agendamentos/agendamentos.page';
import { DashboardPage } from './pages/dashboard/dashboard.page';
import { RelatoriosPage } from './pages/relatorios/relatorios.page';

export const routes: Routes = [
  { path: 'dashboard', component: DashboardPage },
  { path: 'servicos', component: ServicosPage },
  { path: 'clientes', component: ClientesPage },
  { path: 'barbeiros', component: BarbeirosPage },
  { path: 'agendamentos', component: AgendamentosPage },
  { path: 'relatorios', component: RelatoriosPage },
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  { path: '**', redirectTo: 'dashboard' }
];
