import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of, throwError } from 'rxjs';
import { ClientePortalPage } from './cliente-portal.page';
import { AuthService } from '../../services/auth.service';
import { AreaCliente, PortalService } from '../../services/portal.service';
import { BarbeariaPublica } from '../../models/catalogo.model';

const unidade: BarbeariaPublica = { _id: 'centro', nome: 'Unidade Centro', endereco: 'Rua A', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', estado: 'SP', cep: '', descricao: '', telefone: '', latitude: null, longitude: null, horarioAbertura: '09:00', horarioFechamento: '18:00', diasFuncionamento: [1, 2], timezone: 'America/Sao_Paulo', quantidadeBarbeiros: 2 };
const area: AreaCliente = { cliente: { _id: 'proprio', nome: 'Cliente', telefone: '11999999999', email: 'cliente@example.test', favorita: false }, agendamentos: [], servicos: [], barbeiros: [], politicaCancelamento: 'Até 2 horas antes.' };

describe('Portal do cliente — etapa 3', () => {
  const api = { cliente: vi.fn(), catalogo: vi.fn(), atualizarPerfil: vi.fn() };
  beforeEach(async () => {
    vi.resetAllMocks();
    api.cliente.mockReturnValue(of(area));
    api.catalogo.mockReturnValue(of({ barbearias: [unidade] }));
    await TestBed.configureTestingModule({
      imports: [ClientePortalPage],
      providers: [provideRouter([{ path: 'cliente', component: ClientePortalPage }]), { provide: PortalService, useValue: api }, { provide: AuthService, useValue: { sair: vi.fn() } }]
    }).compileComponents();
  });

  async function abrir(aba = 'inicio') {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl(`/cliente?aba=${aba}`, ClientePortalPage);
    harness.detectChanges();
    return { harness, page, elemento: harness.routeNativeElement! };
  }

  it('mostra barbearias reais e sugestão opcional para cliente sem endereço', async () => {
    const { elemento } = await abrir();
    expect(elemento.querySelectorAll('.shop-card').length).toBe(1);
    expect(elemento.textContent).toContain('Unidade Centro');
    expect(elemento.textContent).toContain('Cadastre seu endereço');
    expect(elemento.textContent).not.toContain('km em linha reta');
    expect(api.cliente).toHaveBeenCalledWith('inicio');
  });

  it('pesquisa sem requisições extras, mostra vazio e permite limpar', async () => {
    const { harness, elemento } = await abrir();
    const busca = elemento.querySelector<HTMLInputElement>('#busca-unidades')!;
    busca.value = 'inexistente'; busca.dispatchEvent(new Event('input')); harness.detectChanges();
    expect(elemento.textContent).toContain('Nenhuma barbearia encontrada.');
    const limpar = [...elemento.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Limpar pesquisa')!;
    limpar.click(); harness.detectChanges();
    expect(elemento.querySelectorAll('.shop-card').length).toBe(1);
    expect(api.catalogo).toHaveBeenCalledTimes(1);
  });

  it('retira Agendar agora do Perfil e mantém o formulário sem endereço obrigatório', async () => {
    const { elemento, page } = await abrir('perfil');
    expect(elemento.querySelector('header')?.textContent).not.toContain('Agendar agora');
    expect(elemento.querySelector('#cliente-cidade')).not.toBeNull();
    expect(page.perfilForm.valid).toBe(true);
    expect(api.catalogo).not.toHaveBeenCalled();
  });

  it('Novo agendamento navega para a aba existente via query parameter', async () => {
    const { elemento, page, harness } = await abrir('agenda');
    expect(elemento.querySelector('header')?.textContent).toContain('Novo agendamento');
    expect(elemento.querySelector('header')?.textContent).not.toContain('Agendar agora');
    const router = TestBed.inject(Router);
    const navegar = vi.spyOn(router, 'navigate');
    elemento.querySelector<HTMLButtonElement>('header button')!.click();
    await navegar.mock.results[0].value;
    harness.detectChanges();
    expect(router.url).toBe('/cliente?aba=agendar');
    expect(page.aba()).toBe('agendar');
    expect(api.cliente).toHaveBeenLastCalledWith('agendar');
  });

  it('acesso direto à aba Agendar continua funcionando', async () => {
    const { elemento, page } = await abrir('agendar');
    expect(page.aba()).toBe('agendar');
    expect(elemento.querySelector('.booking')).not.toBeNull();
  });

  it('copia endereço e comunica sucesso ou falha', async () => {
    const { page } = await abrir();
    const escrever = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: escrever } });
    await page.copiarEndereco(unidade);
    expect(escrever).toHaveBeenCalledWith('Rua A, 10, Centro, São Paulo / SP');
    expect(page.sucesso()).toBe('Endereço copiado.');
    escrever.mockRejectedValue(new Error('Negado'));
    await page.copiarEndereco(unidade);
    expect(page.erro()).toContain('copie manualmente');
    expect(page.sucesso()).toBe('');
  });

  it('salva o endereço sem enviar ID de cliente e atualiza o estado local', async () => {
    api.atualizarPerfil.mockReturnValue(of({ ...area.cliente, endereco: { cidade: 'São Paulo', bairro: 'Centro' } }));
    const { page } = await abrir('perfil');
    page.perfilForm.controls.endereco.patchValue({ cidade: 'São Paulo', bairro: 'Centro' });
    page.salvarPerfil();
    expect(api.atualizarPerfil.mock.calls[0][0]._id).toBeUndefined();
    expect(page.dados()?.cliente.endereco?.cidade).toBe('São Paulo');
    expect(page.resultados()).toEqual([]);
    expect(page.sucesso()).toBe('Perfil atualizado.');
  });

  it('falha inicial do perfil permanece visível com ação de repetir', async () => {
    api.cliente.mockReturnValue(throwError(() => new Error('Falha')));
    const { elemento } = await abrir();
    expect(elemento.textContent).toContain('Não foi possível carregar sua área.');
    expect(elemento.textContent).toContain('Tentar novamente');
  });

  it('falha do catálogo não vira resultado vazio nem oculta o perfil', async () => {
    api.catalogo.mockReturnValue(throwError(() => new Error('Falha')));
    const { elemento } = await abrir();
    expect(elemento.textContent).toContain('Não foi possível carregar as barbearias.');
    expect(elemento.textContent).not.toContain('Nenhuma barbearia encontrada.');
  });
});
