import { TestBed } from '@angular/core/testing';
import { provideRouter, ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { DashboardPage } from './dashboard.page';
import { DashboardService, IndicadoresDashboard } from '../../services/dashboard.service';
import { authGuard } from '../../services/auth.guard';
import { AuthService } from '../../services/auth.service';
import { routes } from '../../app.routes';
const dados: IndicadoresDashboard = {
  atualizadoEm:'2026-03-01T12:00:00Z',unidade:'todas',periodo:'mes',unidades:[{_id:'u',nome:'Centro'}],intervalos:[],
  agendamentos:{total:5,porStatus:{agendado:1,confirmado:1,em_atendimento:1,concluido:1,cancelado:1}},
  clientesAtendidos:1,assinaturas:{ativas:2,pendentes:3},recompensasResgatadas:4,concluidosPorDia:[{data:'2026-03-01',total:1}]
};
const api={consultar:vi.fn()};
beforeEach(()=>{vi.resetAllMocks();api.consultar.mockReturnValue(of(structuredClone(dados)));});
function abrir(){TestBed.configureTestingModule({imports:[DashboardPage],providers:[provideRouter([]),{provide:DashboardService,useValue:api}]});const f=TestBed.createComponent(DashboardPage);f.detectChanges();return f;}
describe('Dashboard Gerencial',()=>{
  it('renderiza cards e dois gráficos com rótulos',()=>{const f=abrir();expect(f.nativeElement.textContent).toContain('Dashboard Gerencial');expect(f.nativeElement.querySelectorAll('.metrics article').length).toBe(10);expect(f.nativeElement.querySelectorAll('.graficos section').length).toBe(2);expect(f.nativeElement.textContent).toContain('Assinaturas ativas agora');});
  it('seleção de unidade consulta API sem listas pessoais',()=>{const f=abrir();const select:HTMLSelectElement=f.nativeElement.querySelector('select');select.value='u';select.dispatchEvent(new Event('change'));expect(api.consultar).toHaveBeenLastCalledWith('u','mes');});
  it('seleção de período atualiza série',()=>{const f=abrir();api.consultar.mockReturnValue(of({...dados,concluidosPorDia:[{data:'2026-02-28',total:9}]}));f.componentInstance.filtrar('todas','7dias');f.detectChanges();expect(api.consultar).toHaveBeenLastCalledWith('todas','7dias');expect(f.nativeElement.querySelector('time').textContent).toContain('28/02');expect(f.componentInstance.maximo()).toBe(9);});
  it('atualizar mantém filtros selecionados',()=>{const f=abrir();f.componentInstance.filtrar('u','30dias');f.componentInstance.carregar();expect(api.consultar).toHaveBeenLastCalledWith('u','30dias');});
  it('loading oculta indicadores antigos e bloqueia atualizar',()=>{const f=abrir();api.consultar.mockReturnValue(new Subject());f.componentInstance.carregar();f.detectChanges();expect(f.nativeElement.textContent).toContain('Carregando indicadores');expect(f.nativeElement.querySelector('button').disabled).toBe(true);expect(f.nativeElement.querySelector('.metrics')).toBeNull();});
  it('nova seleção cancela requisição anterior',()=>{const s=new Subject<IndicadoresDashboard>();api.consultar.mockReturnValue(s);const f=abrir();api.consultar.mockReturnValue(of(dados));f.componentInstance.filtrar('u','hoje');expect(s.observed).toBe(false);});
  it('erro não exibe stack nem números antigos',()=>{const f=abrir();api.consultar.mockReturnValue(throwError(()=>new Error('Mongo stack')));f.componentInstance.carregar();f.detectChanges();expect(f.nativeElement.textContent).toContain('Não foi possível');expect(f.nativeElement.textContent).not.toContain('Mongo stack');expect(f.nativeElement.querySelector('.metrics')).toBeNull();});
  it('vazio preserva zeros e série sem erro',()=>{api.consultar.mockReturnValue(of({...dados,agendamentos:{total:0,porStatus:{agendado:0,confirmado:0,em_atendimento:0,concluido:0,cancelado:0}},clientesAtendidos:0,assinaturas:{ativas:0,pendentes:0},recompensasResgatadas:0}));const f=abrir();expect(f.nativeElement.textContent).toContain('indicadores estão zerados');expect(f.nativeElement.querySelectorAll('.metrics article').length).toBe(10);});
  it('gestor sem unidade recebe mensagem específica',()=>{api.consultar.mockReturnValue(of({...dados,unidades:[]}));expect(abrir().nativeElement.textContent).toContain('Nenhuma unidade vinculada');});
  it('barras possuem valores e legendas sem depender de cor',()=>{const f=abrir();expect(f.nativeElement.querySelectorAll('.status li strong').length).toBe(5);expect(f.nativeElement.textContent).toContain('Confirmado');expect(f.nativeElement.querySelector('.barras time').getAttribute('datetime')).toBe('2026-03-01');});
});
describe('Navegação e contrato HTTP',()=>{
  for(const perfil of ['cliente','barbeiro','recepcao','admin']) it(`guard do dashboard: ${perfil}`,()=>{
    const rota=routes.find(r=>r.path==='dashboard')!;
    TestBed.configureTestingModule({providers:[provideRouter([]),{provide:AuthService,useValue:{autenticado:()=>true,temPerfil:(...p:string[])=>p.includes(perfil),rotaInicial:()=>'/login'}}]});
    const resultado=TestBed.runInInjectionContext(()=>authGuard({data:rota.data} as ActivatedRouteSnapshot,{} as RouterStateSnapshot));
    if(perfil==='admin')expect(resultado).toBe(true);else expect(TestBed.inject(Router).serializeUrl(resultado as UrlTree)).toBe('/login');
  });
  it('recepção tem destino operacional e gestor mantém dashboard',()=>{
    TestBed.configureTestingModule({providers:[provideRouter([]),provideHttpClient()]});const auth=TestBed.inject(AuthService);
    auth.usuario.set({nome:'Teste',email:'teste@example.test',perfil:'recepcao'});expect(auth.rotaInicial()).toBe('/agendamentos');
    auth.usuario.set({nome:'Teste',email:'teste@example.test',perfil:'admin'});expect(auth.rotaInicial()).toBe('/dashboard');
  });
  it('consulta agregada envia somente filtros',()=>{
    TestBed.configureTestingModule({providers:[provideHttpClient(),provideHttpClientTesting()]});const http=TestBed.inject(HttpTestingController);
    TestBed.inject(DashboardService).consultar('u','7dias').subscribe();const req=http.expectOne(r=>r.url.endsWith('/dashboard'));expect(req.request.method).toBe('GET');expect(req.request.params.keys().sort()).toEqual(['periodo','unidade']);req.flush(dados);http.verify();
  });
});
