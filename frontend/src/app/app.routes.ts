import { Routes } from '@angular/router';
import { LoginPage } from './pages/login/login.page';
import { authGuard, profissionalGuard } from './services/auth.guard';

export const routes: Routes = [
  { path: 'cadastro', title: 'Cadastro | Barber Club', loadComponent: () => import('./pages/cadastro/cadastro.page').then(m => m.CadastroPage) },
  { path: 'login', title: 'Entrar | Barber Club', component: LoginPage },
  { path: 'planos', title: 'Planos e assinaturas | Barber Club', loadComponent: () => import('./pages/planos/planos.page').then(m => m.PlanosPage), canActivate: [authGuard], data: { perfis: ['cliente', 'admin'] } },
  { path: 'fidelidade', title: 'Fidelidade | Barber Club', loadComponent: () => import('./pages/fidelidade/fidelidade.page').then(m => m.FidelidadePage), canActivate: [authGuard], data: { perfis: ['cliente', 'admin', 'barbeiro'] } },
  { path: 'minha-barbearia', title: 'Minha Barbearia | Barber Club', loadComponent: () => import('./pages/minha-barbearia/minha-barbearia.page').then(m => m.MinhaBarbeariaPage), canActivate: [authGuard], data: { perfis: ['admin'] } },
  { path: 'dashboard', title: 'Visão geral | Barber Club', loadComponent: () => import('./pages/dashboard/dashboard.page').then(m => m.DashboardPage), canActivate:[authGuard], data:{perfis:['admin']} },
  { path: 'servicos', title: 'Serviços | Barber Club', loadComponent: () => import('./pages/servicos/servicos.page').then(m => m.ServicosPage), canActivate:[authGuard], data:{perfis:['admin','recepcao']} },
  { path: 'clientes', title: 'Clientes | Barber Club', loadComponent: () => import('./pages/clientes/clientes.page').then(m => m.ClientesPage), canActivate:[authGuard], data:{perfis:['admin','recepcao']} },
  { path: 'barbeiros', title: 'Barbeiros | Barber Club', loadComponent: () => import('./pages/barbeiros/barbeiros.page').then(m => m.BarbeirosPage), canActivate:[authGuard], data:{perfis:['admin','recepcao']} },
  { path: 'agendamentos', title: 'Agenda | Barber Club', loadComponent: () => import('./pages/agendamentos/agendamentos.page').then(m => m.AgendamentosPage), canActivate:[authGuard], data:{perfis:['admin','recepcao']} },
  { path: 'relatorios', title: 'Relatórios | Barber Club', loadComponent: () => import('./pages/relatorios/relatorios.page').then(m => m.RelatoriosPage), canActivate:[authGuard], data:{perfis:['admin']} },
  { path: 'cliente', title: 'Área do cliente | Barber Club', loadComponent: () => import('./pages/cliente-portal/cliente-portal.page').then(m => m.ClientePortalPage), canActivate:[authGuard], data:{perfis:['cliente']} },
  { path: 'profissional', title: 'Minha Agenda | Barber Club', loadComponent: () => import('./pages/barbeiro-portal/barbeiro-portal.page').then(m => m.BarbeiroPortalPage), canActivate:[profissionalGuard] },
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  { path: '**', redirectTo: 'dashboard' }
];
