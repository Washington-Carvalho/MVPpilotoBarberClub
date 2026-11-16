import { Routes } from '@angular/router';
import { LoginPage } from './pages/login/login.page';
import { authGuard, profissionalGuard } from './services/auth.guard';

export const routes: Routes = [
  // Rota pública de login
  { path: 'login', component: LoginPage },

  // [NOVO] Rota pública de cadastro de novos clientes (carregada sob demanda via lazy loading)
  { path: 'cadastro', loadComponent: () => import('./pages/cadastro/cadastro.page').then(m => m.CadastroPage) },

  // Rotas protegidas por perfil (exigem autenticação via authGuard ou profissionalGuard)
  { path: 'planos', loadComponent: () => import('./pages/planos/planos.page').then(m => m.PlanosPage), canActivate: [authGuard], data: { perfis: ['cliente', 'admin'] } },
  { path: 'fidelidade', loadComponent: () => import('./pages/fidelidade/fidelidade.page').then(m => m.FidelidadePage), canActivate: [authGuard], data: { perfis: ['cliente', 'admin', 'barbeiro'] } },
  { path: 'minha-barbearia', loadComponent: () => import('./pages/minha-barbearia/minha-barbearia.page').then(m => m.MinhaBarbeariaPage), canActivate: [authGuard], data: { perfis: ['admin'] } },
  { path: 'dashboard', loadComponent: () => import('./pages/dashboard/dashboard.page').then(m => m.DashboardPage), canActivate: [authGuard], data: { perfis: ['admin'] } },
  { path: 'servicos', loadComponent: () => import('./pages/servicos/servicos.page').then(m => m.ServicosPage), canActivate: [authGuard], data: { perfis: ['admin', 'recepcao'] } },
  { path: 'clientes', loadComponent: () => import('./pages/clientes/clientes.page').then(m => m.ClientesPage), canActivate: [authGuard], data: { perfis: ['admin', 'recepcao'] } },
  { path: 'barbeiros', loadComponent: () => import('./pages/barbeiros/barbeiros.page').then(m => m.BarbeirosPage), canActivate: [authGuard], data: { perfis: ['admin', 'recepcao'] } },
  { path: 'agendamentos', loadComponent: () => import('./pages/agendamentos/agendamentos.page').then(m => m.AgendamentosPage), canActivate: [authGuard], data: { perfis: ['admin', 'recepcao'] } },
  { path: 'relatorios', loadComponent: () => import('./pages/relatorios/relatorios.page').then(m => m.RelatoriosPage), canActivate: [authGuard], data: { perfis: ['admin'] } },
  { path: 'cliente', loadComponent: () => import('./pages/cliente-portal/cliente-portal.page').then(m => m.ClientePortalPage), canActivate: [authGuard], data: { perfis: ['cliente'] } },
  { path: 'profissional', loadComponent: () => import('./pages/barbeiro-portal/barbeiro-portal.page').then(m => m.BarbeiroPortalPage), canActivate: [profissionalGuard] },

  // Redirecionamento padrão caso a URL esteja vazia ou não exista
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  { path: '**', redirectTo: 'dashboard' }
];
