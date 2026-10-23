import { Routes } from '@angular/router';
import { ServicosPage } from './pages/servicos/servicos.page';
import { ClientesPage } from './pages/clientes/clientes.page';
import { BarbeirosPage } from './pages/barbeiros/barbeiros.page';
import { AgendamentosPage } from './pages/agendamentos/agendamentos.page';
import { DashboardPage } from './pages/dashboard/dashboard.page';
import { RelatoriosPage } from './pages/relatorios/relatorios.page';
import { LoginPage } from './pages/login/login.page';
import { authGuard, profissionalGuard } from './services/auth.guard';
import { ClientePortalPage } from './pages/cliente-portal/cliente-portal.page';
import { BarbeiroPortalPage } from './pages/barbeiro-portal/barbeiro-portal.page';
import { MinhaBarbeariaPage } from './pages/minha-barbearia/minha-barbearia.page';

export const routes: Routes = [
  { path: 'login', component: LoginPage },
  { path: 'planos', loadComponent: () => import('./pages/planos/planos.page').then(m => m.PlanosPage), canActivate: [authGuard], data: { perfis: ['cliente', 'admin'] } },
  { path: 'fidelidade', loadComponent: () => import('./pages/fidelidade/fidelidade.page').then(m => m.FidelidadePage), canActivate: [authGuard], data: { perfis: ['cliente', 'admin', 'barbeiro'] } },
  { path: 'minha-barbearia', component: MinhaBarbeariaPage, canActivate: [authGuard], data: { perfis: ['admin'] } },
  { path: 'dashboard', component: DashboardPage, canActivate:[authGuard], data:{perfis:['admin','recepcao']} },
  { path: 'servicos', component: ServicosPage, canActivate:[authGuard], data:{perfis:['admin','recepcao']} },
  { path: 'clientes', component: ClientesPage, canActivate:[authGuard], data:{perfis:['admin','recepcao']} },
  { path: 'barbeiros', component: BarbeirosPage, canActivate:[authGuard], data:{perfis:['admin','recepcao']} },
  { path: 'agendamentos', component: AgendamentosPage, canActivate:[authGuard], data:{perfis:['admin','recepcao']} },
  { path: 'relatorios', component: RelatoriosPage, canActivate:[authGuard], data:{perfis:['admin']} },
  { path: 'cliente', component: ClientePortalPage, canActivate:[authGuard], data:{perfis:['cliente']} },
  { path: 'profissional', component: BarbeiroPortalPage, canActivate:[profissionalGuard] },
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  { path: '**', redirectTo: 'dashboard' }
];
