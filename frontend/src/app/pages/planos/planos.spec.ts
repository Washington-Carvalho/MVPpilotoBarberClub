import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AssinaturasService, AssinaturaCliente, DetalheAssinatura, PlanoServico } from '../../services/assinaturas.service';
import { AuthService } from '../../services/auth.service';
import { ConfirmacaoService } from '../../services/confirmacao.service';
import { PlanosPage } from './planos.page';
import { PlanosUnidadeComponent } from './planos-unidade.component';
import { AssinaturaDetalheComponent } from './assinatura-detalhe.component';

const pagina = <T>(itens: T[], numero = 1, mais = false) => ({ itens, pagina: numero, temProxima: mais });
const plano: PlanoServico = { _id: 'v1', plano: 'p1', nome: 'Essencial', descricao: 'Cortes do mês', precoCentavos: 7990, ativo: true, versao: 1, beneficios: [{ servico: 's', nome: 'Corte', quantidade: 2 }] };
const assinatura: AssinaturaCliente = { _id: 'a', nome: 'Essencial', planoVersao: 1, precoCentavos: 7990, status: 'pendente', cliente: { _id: 'c', nome: 'Cliente' }, revisao: 0, timezone: 'America/Sao_Paulo', cancelamentoSolicitadoEm: null, beneficios: plano.beneficios };
const detalhe: DetalheAssinatura = { assinatura, statusEfetivo: 'pendente', proximoInicio: '2026-10-21', periodo: null, beneficios: [] };
const api = { unidades: vi.fn(), planos: vi.fn(), assinaturas: vi.fn(), servicos: vi.fn(), pendencias: vi.fn(), detalhe: vi.fn(), periodos: vi.fn(), consumos: vi.fn(), eventos: vi.fn(), solicitar: vi.fn(), salvar: vi.fn(), vincular: vi.fn(), pagar: vi.fn(), alterar: vi.fn(), cancelar: vi.fn(), recuperar: vi.fn(), resolver: vi.fn() };
const confirmacao = { pedir: vi.fn() };

beforeEach(() => {
  vi.resetAllMocks();
  api.unidades.mockReturnValue(of(pagina([{ _id: 'u', nome: 'Centro', ativo: true }])));
  api.planos.mockReturnValue(of(pagina([plano]))); api.assinaturas.mockReturnValue(of(pagina([assinatura])));
  api.servicos.mockReturnValue(of(pagina([{ _id: 's', nome: 'Corte', vinculado: true }]))); api.pendencias.mockReturnValue(of(pagina([])));
  api.detalhe.mockReturnValue(of(detalhe)); api.periodos.mockReturnValue(of(pagina([]))); api.consumos.mockReturnValue(of(pagina([]))); api.eventos.mockReturnValue(of(pagina([])));
  for(const fn of [api.solicitar, api.salvar, api.vincular, api.pagar, api.alterar, api.cancelar, api.recuperar, api.resolver]) fn.mockReturnValue(of({}));
  confirmacao.pedir.mockResolvedValue(true);
});

describe('Meus Planos por unidade', () => {
  function abrir() {
    TestBed.configureTestingModule({ imports: [PlanosPage], providers: [provideRouter([]), { provide: AssinaturasService, useValue: api }, { provide: ConfirmacaoService, useValue: confirmacao }, { provide: AuthService, useValue: { temPerfil: () => false } }] });
    const f = TestBed.createComponent(PlanosPage); f.detectChanges(); return f;
  }
  it('carrega catálogo e informa contratação presencial pendente', () => {
    const f = abrir(); expect(f.nativeElement.textContent).toContain('Meus Planos'); expect(f.nativeElement.textContent).toContain('Essencial'); expect(api.planos).toHaveBeenCalledWith('u', 1);
  });
  it('loading impede consultas duplicadas de unidades', () => {
    api.unidades.mockReturnValue(new Subject()); const f = abrir(); f.componentInstance.carregar(); expect(api.unidades).toHaveBeenCalledTimes(1); expect(f.nativeElement.textContent).toContain('Carregando unidades');
  });
  it('mostra vazio sem unidades', () => { api.unidades.mockReturnValue(of(pagina([]))); const f = abrir(); expect(f.nativeElement.textContent).toContain('Nenhuma unidade disponível'); });
  it('erro de API não mostra stack ou mensagem técnica', () => { api.unidades.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500, error: { mensagem: 'Mongo stack' } }))); const f = abrir(); expect(f.nativeElement.textContent).toContain('Não foi possível'); expect(f.nativeElement.textContent).not.toContain('Mongo stack'); });
});

describe('Catálogo e gerenciamento', () => {
  function abrir(gestor = false) {
    TestBed.configureTestingModule({ imports: [PlanosUnidadeComponent], providers: [{ provide: AssinaturasService, useValue: api }, { provide: ConfirmacaoService, useValue: confirmacao }] });
    const f = TestBed.createComponent(PlanosUnidadeComponent); f.componentRef.setInput('unidade', 'u'); f.componentRef.setInput('gestor', gestor); f.detectChanges(); return f;
  }
  it('cliente solicita contrato com referência idempotente', async () => {
    const f = abrir(); await f.componentInstance.solicitar(plano); expect(api.solicitar).toHaveBeenCalledWith('u', plano, expect.any(String)); expect(f.componentInstance.sucesso()).toContain('Aguarde');
  });
  it('cancelar confirmação não solicita assinatura', async () => { confirmacao.pedir.mockResolvedValue(false); const f = abrir(); await f.componentInstance.solicitar(plano); expect(api.solicitar).not.toHaveBeenCalled(); });
  it('repetição após falha conserva referência da solicitação', async () => {
    api.solicitar.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 }))); const f = abrir(); await f.componentInstance.solicitar(plano); await f.componentInstance.solicitar(plano); expect(api.solicitar.mock.calls[0][2]).toBe(api.solicitar.mock.calls[1][2]);
  });
  it('cliente não vê editor administrativo', () => { const f = abrir(); expect(f.nativeElement.textContent).not.toContain('Criar ou editar plano'); expect(api.servicos).not.toHaveBeenCalled(); });
  it('falha de consulta não é apresentada como catálogo vazio', () => {
    api.planos.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    const f = abrir(); expect(f.nativeElement.textContent).toContain('Não foi possível');
    expect(f.nativeElement.textContent).not.toContain('Nenhum plano');
    expect(f.nativeElement.textContent).not.toContain('Nenhuma assinatura');
  });
  it('cria plano com preço em centavos e benefícios explícitos', () => {
    const f = abrir(true), c = f.componentInstance; c.form.patchValue({ nome: 'Novo', preco: 79.9 }); c.adicionar('s', '2'); c.salvar(); expect(api.salvar).toHaveBeenCalledWith('u', expect.objectContaining({ precoCentavos: 7990, versao: 0, beneficios: [{ servico: 's', quantidade: 2 }] }), '');
  });
  it('edição envia identidade e versão existente, sem mudar contratos', () => {
    const f = abrir(true), c = f.componentInstance; c.editar(plano); c.form.patchValue({ preco: 99.9 }); c.salvar(); expect(api.salvar).toHaveBeenCalledWith('u', expect.objectContaining({ precoCentavos: 9990, versao: 1 }), 'p1');
  });
  it('rejeita benefício repetido ou sem vínculo', () => {
    const f = abrir(true), c = f.componentInstance; c.adicionar('s', '2'); c.adicionar('s', '2'); c.adicionar('alheio', '1'); expect(c.beneficios()).toHaveLength(1); expect(c.erro()).toContain('vinculado');
  });
  it('pagina assinaturas e catálogo no backend', () => { const f = abrir(); f.componentInstance.carregar(2, 3); expect(api.planos).toHaveBeenLastCalledWith('u', 2); expect(api.assinaturas).toHaveBeenLastCalledWith('u', 3); });
  it('recuperação atualiza pendências', () => { const f = abrir(true); f.componentInstance.recuperar(); expect(api.recuperar).toHaveBeenCalledWith('u'); expect(api.pendencias).toHaveBeenCalledTimes(2); });
  it('estado vazio não inventa planos ou contratos', () => { api.planos.mockReturnValue(of(pagina([]))); api.assinaturas.mockReturnValue(of(pagina([]))); const f = abrir(); expect(f.nativeElement.textContent).toContain('Nenhum plano'); expect(f.nativeElement.textContent).toContain('Nenhuma assinatura'); });
});

describe('Contrato, pagamento e histórico', () => {
  function abrir(gestor = true) {
    TestBed.configureTestingModule({ imports: [AssinaturaDetalheComponent], providers: [{ provide: AssinaturasService, useValue: api }, { provide: ConfirmacaoService, useValue: confirmacao }] });
    const f = TestBed.createComponent(AssinaturaDetalheComponent); f.componentRef.setInput('unidade', 'u'); f.componentRef.setInput('id', 'a'); f.componentRef.setInput('gestor', gestor); f.detectChanges(); return f;
  }
  it('explica pendência de confirmação e histórico vazio', () => { const f = abrir(false); expect(f.nativeElement.textContent).toContain('depende da confirmação'); expect(f.nativeElement.textContent).toContain('Nenhum pagamento'); expect(f.nativeElement.textContent).not.toContain('Confirmar pagamento manual'); });
  it('mostra saldo de benefícios sem consumir', () => { api.detalhe.mockReturnValue(of({ ...detalhe, beneficios: [{ servico: 's', nome: 'Corte', quantidade: 4, utilizados: 1 }] })); const f = abrir(false); expect(f.nativeElement.textContent).toContain('3 disponíveis'); expect(api.pagar).not.toHaveBeenCalled(); });
  it('confirma pagamento manual com valor contratado e período definido', async () => { const f = abrir(); await f.componentInstance.pagar(); expect(api.pagar).toHaveBeenCalledWith('u', 'a', expect.objectContaining({ valorCentavos: 7990, inicio: '2026-10-21', revisao: 0, metodo: 'pix_presencial' })); });
  it('cancelar confirmação não registra pagamento', async () => { confirmacao.pedir.mockResolvedValue(false); const f = abrir(); await f.componentInstance.pagar(); expect(api.pagar).not.toHaveBeenCalled(); });
  it('falha mantém referência e data do pagamento para repetição', async () => { api.pagar.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 }))); const f = abrir(); await f.componentInstance.pagar(); await f.componentInstance.pagar(); expect(api.pagar.mock.calls[0][2]).toEqual(api.pagar.mock.calls[1][2]); });
  it('renovação apresenta ação e preserva competência do backend', () => { api.detalhe.mockReturnValue(of({ ...detalhe, assinatura: { ...assinatura, status: 'ativa' } })); const f = abrir(); expect(f.nativeElement.textContent).toContain('Renovar com pagamento'); });
  it('cancelamento administrativo exige justificativa', async () => { const f = abrir(); await f.componentInstance.alterar('cancelar'); expect(api.alterar).not.toHaveBeenCalled(); f.componentInstance.justificativa.setValue('Pedido do cliente'); await f.componentInstance.alterar('cancelar'); expect(api.alterar).toHaveBeenCalledWith('u', 'a', expect.objectContaining({ acao: 'cancelar', justificativa: 'Pedido do cliente' })); });
  it('cliente solicita cancelamento sem endpoint administrativo', async () => { const f = abrir(false); await f.componentInstance.cancelar(); expect(api.cancelar).toHaveBeenCalledWith('u', 'a'); expect(api.alterar).not.toHaveBeenCalled(); });
  it('históricos têm paginação independente', () => { const f = abrir(); f.componentInstance.carregar(2, 3, 4); expect(api.periodos).toHaveBeenLastCalledWith('u', 'a', 2); expect(api.consumos).toHaveBeenLastCalledWith('u', 'a', 3); expect(api.eventos).toHaveBeenLastCalledWith('u', 'a', 4); });
});

describe('Contrato HTTP de assinaturas', () => {
  it('consulta pessoal sem enviar cliente arbitrário e envia somente dados manuais', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const service = TestBed.inject(AssinaturasService), http = TestBed.inject(HttpTestingController);
    service.assinaturas('u', 2).subscribe(); const req = http.expectOne(r => r.url.endsWith('/u/assinaturas')); expect(req.request.params.keys()).toEqual(['pagina']); req.flush(pagina([])); http.verify();
  });
});
