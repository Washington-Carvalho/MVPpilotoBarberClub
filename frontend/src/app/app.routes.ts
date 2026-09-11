import { Routes } from '@angular/router';
import { ServicosPage } from './pages/servicos/servicos.page';
import { ClientesPage } from './pages/clientes/clientes.page';
import { BarbeirosPage } from './pages/barbeiros/barbeiros.page';
import { AgendamentosPage } from './pages/agendamentos/agendamentos.page';
import { DashboardPage } from './pages/dashboard/dashboard.page';
import { RelatoriosPage } from './pages/relatorios/relatorios.page';
import { LoginPage } from './pages/login/login.page';
import { authGuard } from './services/auth.guard';

export const routes: Routes = [
  { path: 'login', component: LoginPage },
  { path: 'dashboard', component: DashboardPage, canActivate:[authGuard] },
  { path: 'servicos', component: ServicosPage, canActivate:[authGuard], data:{perfis:['admin','recepcao']} },
  { path: 'clientes', component: ClientesPage, canActivate:[authGuard], data:{perfis:['admin','recepcao']} },
  { path: 'barbeiros', component: BarbeirosPage, canActivate:[authGuard], data:{perfis:['admin','recepcao']} },
  { path: 'agendamentos', component: AgendamentosPage, canActivate:[authGuard] },
  { path: 'relatorios', component: RelatoriosPage, canActivate:[authGuard], data:{perfis:['admin']} },
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  { path: '**', redirectTo: 'dashboard' }
];
