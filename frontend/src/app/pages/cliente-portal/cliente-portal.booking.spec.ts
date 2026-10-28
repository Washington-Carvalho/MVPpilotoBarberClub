import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of, Subject, throwError } from 'rxjs';
import { ClientePortalPage } from './cliente-portal.page';
import { AuthService } from '../../services/auth.service';
import { AreaCliente, PortalService, ProfissionalCatalogo } from '../../services/portal.service';
import { BarbeariaPublica } from '../../models/catalogo.model';
import { Agendamento } from '../../models/agendamento.model';
import { HttpErrorResponse } from '@angular/common/http';
import { ConfirmacaoService } from '../../services/confirmacao.service';

const a = '000000000000000000000001', b = '000000000000000000000002', s = '000000000000000000000003';
const unidade = (id: string, nome: string): BarbeariaPublica => ({ _id: id, nome, endereco: 'Rua A', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', estado: 'SP', cep: '', descricao: '', telefone: '', latitude: null, longitude: null, horarioAbertura: '09:00', horarioFechamento: '18:00', diasFuncionamento: [1, 2], timezone: 'America/Sao_Paulo', quantidadeBarbeiros: 1 });
const profissional = (id: string): ProfissionalCatalogo => ({ _id: `profissional-${id}`, nome: `Equipe ${id === a ? 'A' : 'B'}`, especialidades: '', barbearia: id });
const area: AreaCliente = { cliente: { _id: 'cliente', nome: 'Cliente', telefone: '11999999999', email: 'cliente@example.test', favorita: false }, agendamentos: [], servicos: [{ _id: s, nome: 'Corte', duracao: 30, preco: 35, ativo: true, createdAt: '', updatedAt: '' }], barbeiros: [], politicaCancelamento: 'Até 2 horas antes.' };
const horario = '2099-05-11T13:00:00.000Z';
const atendimento: Agendamento = { _id: '000000000000000000000010', barbearia: unidade(a, 'Unidade A'), cliente: area.cliente, barbeiro: profissional(a), servico: area.servicos[0], dataHora: horario, status: 'agendado', observacoes: 'Preferência', createdAt: horario, updatedAt: horario };

describe('Agendamento multiunidade', () => {
  const api = { cliente: vi.fn(), catalogo: vi.fn(), profissionais: vi.fn(), horarios: vi.fn(), agendar: vi.fn(), remarcar: vi.fn(), agendamento: vi.fn(), cobertura: vi.fn(), cancelar: vi.fn() };
  beforeEach(async () => {
    vi.resetAllMocks();
    api.cliente.mockReturnValue(of(area));
    api.catalogo.mockReturnValue(of({ barbearias: [unidade(a, 'Unidade A'), unidade(b, 'Unidade B')] }));
    api.profissionais.mockImplementation((id: string) => of([profissional(id)]));
    api.horarios.mockReturnValue(of([horario]));
    api.agendar.mockReturnValue(of({}));
    api.remarcar.mockReturnValue(of(atendimento));
    api.agendamento.mockReturnValue(of(atendimento));
    api.cobertura.mockReturnValue(of({ cobertura: { assinatura: 'assinatura', periodo: 'periodo' }, nome: 'Plano escolhido' }));
    await TestBed.configureTestingModule({ imports: [ClientePortalPage], providers: [provideRouter([{ path: 'cliente', component: ClientePortalPage }]), { provide: PortalService, useValue: api }, { provide: AuthService, useValue: { sair: vi.fn() } }] }).compileComponents();
  });
  async function abrir(id = '') {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl(`/cliente?aba=agendar${id ? `&barbearia=${id}` : ''}`, ClientePortalPage);
    await harness.fixture.whenStable(); harness.detectChanges();
    return { harness, page, elemento: harness.routeNativeElement! };
  }
  function completar(page: ClientePortalPage) {
    page.form.controls.servico.setValue(s);
    page.form.controls.barbeiro.setValue(profissional(page.unidadeAtual())._id);
    page.form.controls.data.setValue('2099-05-11');
    page.form.controls.dataHora.setValue(horario);
  }

  it('cancelamento descreve histórico preservado e só envia após confirmação', async () => {
    const { page } = await abrir(a);
    const confirmacao = TestBed.inject(ConfirmacaoService);
    api.cancelar.mockReturnValue(of({}));
    const primeira = page.cancelar(atendimento);
    expect(confirmacao.acao()).toBe('Confirmar cancelamento');
    expect(confirmacao.mensagem()).toContain('histórico permanecerá registrado');
    expect(api.cancelar).not.toHaveBeenCalled();
    confirmacao.responder(false); await primeira;
    expect(api.cancelar).not.toHaveBeenCalled();
    const segunda = page.cancelar(atendimento);
    confirmacao.responder(true); await segunda;
    expect(api.cancelar).toHaveBeenCalledExactlyOnceWith(atendimento._id);
  });

  it('cobertura é consultada sem seleção automática e enviada somente por escolha explícita', async () => {
    const { page } = await abrir(a); completar(page); page.consultarCobertura();
    expect(page.usarAssinatura()).toBe(false); expect(page.cobertura()?.nome).toBe('Plano escolhido');
    page.usarAssinatura.set(true); page.confirmar();
    expect(api.agendar).toHaveBeenCalledWith(expect.objectContaining({ assinatura: 'assinatura' }));
  });
  it('trocar horário e remarcar exigem nova seleção de cobertura', async () => {
    const { page } = await abrir(a); completar(page); page.consultarCobertura(); page.usarAssinatura.set(true);
    page.form.controls.dataHora.setValue('2099-05-11T14:00:00.000Z');
    expect(page.usarAssinatura()).toBe(false); expect(page.cobertura()).toBeNull();
    page.iniciarRemarcacao(atendimento); expect(page.usarAssinatura()).toBe(false);
  });
  it('falha na consulta de cobertura não bloqueia agendamento avulso', async () => {
    api.cobertura.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    const { page } = await abrir(a); completar(page); page.consultarCobertura();
    expect(page.erroCobertura()).toContain('Não foi possível'); expect(page.podeConfirmar()).toBe(true);
    page.confirmar(); expect(api.agendar.mock.calls[0][0]).not.toHaveProperty('assinatura');
  });

  it('Remarcar da Agenda reutiliza formulário, exclui o próprio intervalo e atualiza o mesmo ID', async () => {
    api.cliente.mockReturnValue(of({ ...area, agendamentos: [atendimento] }));
    const { page, harness } = await abrir();
    await harness.navigateByUrl('/cliente?aba=agenda'); harness.detectChanges();
    const botao = [...harness.routeNativeElement!.querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent === 'Remarcar')!;
    botao.click(); await harness.fixture.whenStable(); harness.detectChanges();
    expect(page.remarcando()?._id).toBe(atendimento._id);
    expect(harness.routeNativeElement!.textContent).toContain('Confirmar remarcação');
    completar(page);
    expect(api.horarios).toHaveBeenLastCalledWith(a, profissional(a)._id, s, '2099-05-11', atendimento._id);
    page.confirmar();
    expect(api.remarcar).toHaveBeenCalledWith(atendimento._id, expect.objectContaining({ versao: atendimento.updatedAt, dataHora: horario }));
    expect(api.agendar).not.toHaveBeenCalled(); expect(page.sucesso()).toBe('Remarcação concluída.');
  });
  it('cancelar modo de remarcação retorna à Agenda sem nenhuma gravação', async () => {
    const { page, harness } = await abrir(a);
    page.iniciarRemarcacao(atendimento); await harness.fixture.whenStable(); harness.detectChanges();
    const cancelar = [...harness.routeNativeElement!.querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent === 'Cancelar remarcação')!;
    cancelar.click(); await harness.fixture.whenStable();
    expect(page.remarcando()).toBeNull(); expect(page.aba()).toBe('agenda');
    expect(api.remarcar).not.toHaveBeenCalled(); expect(api.agendar).not.toHaveBeenCalled();
  });
  it('URL de remarcação carrega o atendimento autorizado sem reutilizar horário anterior', async () => {
    const { page, harness } = await abrir(a); completar(page);
    await harness.navigateByUrl(`/cliente?aba=agendar&barbearia=${a}&remarcar=${atendimento._id}`);
    expect(api.agendamento).toHaveBeenCalledExactlyOnceWith(atendimento._id);
    expect(page.remarcando()?._id).toBe(atendimento._id); expect(page.form.controls.dataHora.value).toBe('');
    expect(page.podeConfirmar()).toBe(false);
  });
  it('remarcação de registro sem unidade exige seleção explícita', async () => {
    const { page, harness } = await abrir(a);
    page.iniciarRemarcacao({ ...atendimento, barbearia: null }); await harness.fixture.whenStable();
    expect(page.unidadeAtual()).toBe(''); expect(page.podeConfirmar()).toBe(false);
    expect(page.remarcando()?._id).toBe(atendimento._id);
  });
  for (const mensagem of ['Você já possui outro agendamento neste horário.', 'Esta unidade não funciona nesta data.']) {
    it(`remarcação rejeitada mantém modo e mostra: ${mensagem}`, async () => {
      api.remarcar.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409, error: { mensagem } })));
      const { page, harness } = await abrir(a);
      page.iniciarRemarcacao(atendimento); await harness.fixture.whenStable(); completar(page); page.confirmar();
      expect(page.erro()).toBe(mensagem); expect(page.remarcando()?._id).toBe(atendimento._id);
      expect(page.form.controls.dataHora.value).toBe(''); expect(api.agendar).not.toHaveBeenCalled();
    });
  }
  it('falha de conexão não afirma falsamente que a remarcação não foi gravada', async () => {
    api.remarcar.mockReturnValue(throwError(() => new Error('Resposta perdida')));
    const { page, harness } = await abrir(a); page.iniciarRemarcacao(atendimento);
    await harness.fixture.whenStable(); completar(page); page.confirmar();
    expect(page.erro()).toContain('Recarregue a Agenda'); expect(page.erro()).not.toContain('preservado');
  });
  it('consulta pendente de remarcação impede confirmação e não duplica requisição ao trocar unidade', async () => {
    const pendente = new Subject<Agendamento>(); api.agendamento.mockReturnValue(pendente);
    const { page, harness } = await abrir(a);
    await harness.navigateByUrl(`/cliente?aba=agendar&barbearia=${a}&remarcar=${atendimento._id}`);
    await harness.navigateByUrl(`/cliente?aba=agendar&barbearia=${b}&remarcar=${atendimento._id}`);
    completar(page); expect(page.podeConfirmar()).toBe(false); expect(api.agendamento).toHaveBeenCalledTimes(1);
    page.cancelarRemarcacao(); await harness.fixture.whenStable(); pendente.next(atendimento); pendente.complete();
    expect(page.remarcando()).toBeNull();
  });

  it('acesso direto carrega unidades e exige seleção antes dos campos dependentes', async () => {
    const { page, elemento } = await abrir();
    expect(api.catalogo).toHaveBeenCalledTimes(1);
    expect(elemento.querySelectorAll('#agendar-unidade option').length).toBe(3);
    expect(page.form.controls.servico.disabled).toBe(true);
    expect(page.form.controls.barbeiro.disabled).toBe(true);
    expect(page.podeConfirmar()).toBe(false);
    expect(api.profissionais).not.toHaveBeenCalled();
  });
  it('card da Home abre Agendar com a unidade correta e sem repetir catálogo', async () => {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/cliente?aba=inicio', ClientePortalPage);
    harness.detectChanges();
    const cards = harness.routeNativeElement!.querySelectorAll<HTMLButtonElement>('.book-shop');
    expect(cards.length).toBe(2);
    cards[1].click(); await harness.fixture.whenStable(); harness.detectChanges();
    expect(TestBed.inject(Router).url).toContain(`barbearia=${b}`);
    expect(page.aba()).toBe('agendar'); expect(page.unidadeAtual()).toBe(b);
    expect(api.profissionais).toHaveBeenCalledExactlyOnceWith(b);
    expect(api.catalogo).toHaveBeenCalledTimes(1);
  });
  it('Novo agendamento da Agenda inicia a seleção de unidade', async () => {
    const { page, harness } = await abrir(a); completar(page);
    await harness.navigateByUrl('/cliente?aba=agenda'); harness.detectChanges();
    const botao = harness.routeNativeElement!.querySelector<HTMLButtonElement>('header button')!;
    expect(botao.textContent).toContain('Novo agendamento');
    botao.click(); await harness.fixture.whenStable(); harness.detectChanges();
    expect(page.aba()).toBe('agendar'); expect(page.unidadeAtual()).toBe('');
    expect(page.form.controls.barbeiro.value).toBe(''); expect(page.horarios()).toEqual([]);
    expect(page.form.controls.servico.disabled).toBe(true);
  });
  it('pré-seleciona unidade válida da URL e consulta somente sua equipe', async () => {
    const { page, elemento } = await abrir(a);
    expect(page.form.controls.barbearia.value).toBe(a);
    expect(api.profissionais).toHaveBeenCalledExactlyOnceWith(a);
    expect(elemento.querySelector('#agendar-profissional')?.textContent).toContain('Equipe A');
    expect(elemento.querySelector('#agendar-profissional')?.textContent).not.toContain('Equipe B');
    expect(page.form.controls.servico.enabled).toBe(true);
    expect(page.form.controls.barbeiro.disabled).toBe(true);
  });
  for (const id of ['malformado', '000000000000000000000099']) {
    it(`ignora seleção inválida ${id} e remove parâmetro`, async () => {
      const { page } = await abrir(id);
      expect(page.unidadeAtual()).toBe('');
      expect(page.erroUnidade()).toContain('indisponível');
      expect(TestBed.inject(Router).url).not.toContain('barbearia=');
      expect(api.profissionais).not.toHaveBeenCalled();
    });
  }
  it('troca de unidade limpa profissional/data/horário e preserva serviço global e observação', async () => {
    const { page, harness } = await abrir(a);
    completar(page);
    page.form.controls.observacoes.setValue('Preferência');
    expect(page.podeConfirmar()).toBe(true);
    page.form.controls.barbearia.setValue(b);
    await harness.fixture.whenStable();
    expect(page.form.getRawValue()).toEqual({ barbearia: b, servico: s, barbeiro: '', data: '', dataHora: '', observacoes: 'Preferência' });
    expect(page.horarios()).toEqual([]);
    expect(page.podeConfirmar()).toBe(false);
    expect(api.profissionais).toHaveBeenCalledTimes(2);
    expect(page.profissionais()).toEqual([profissional(b)]);
  });
  it('mudança do parâmetro na mesma aba atualiza seleção sem recarregar perfil', async () => {
    const { page, harness } = await abrir(a);
    await harness.navigateByUrl(`/cliente?aba=agendar&barbearia=${b}`);
    expect(page.unidadeAtual()).toBe(b);
    expect(api.cliente).toHaveBeenCalledTimes(1);
    expect(api.profissionais).toHaveBeenCalledTimes(2);
  });
  it('unidade sem profissionais mostra estado vazio e impede avanço', async () => {
    api.profissionais.mockReturnValue(of([]));
    const { page, elemento } = await abrir(a);
    page.form.controls.servico.setValue(s);
    expect(elemento.textContent).toContain('Nenhum profissional disponível nesta unidade.');
    expect(page.form.controls.barbeiro.disabled).toBe(true);
    expect(page.podeConfirmar()).toBe(false);
  });
  it('fluxo completo inclui unidade na consulta, resumo e confirmação', async () => {
    const { page, harness, elemento } = await abrir(a);
    completar(page); harness.detectChanges();
    expect(api.horarios).toHaveBeenCalledWith(a, profissional(a)._id, s, '2099-05-11');
    const resumo = elemento.querySelector('.review')!.textContent;
    expect(resumo).toContain('Unidade A'); expect(resumo).toContain('Rua A, 10');
    expect(resumo).toContain('Equipe A'); expect(resumo).toContain('Corte');
    expect(resumo).toContain('30 min'); expect(resumo).toContain('11/05/2099');
    expect(page.podeConfirmar()).toBe(true);
    page.confirmar();
    expect(api.agendar).toHaveBeenCalledWith({ barbearia: a, barbeiro: profissional(a)._id, servico: s, dataHora: horario, observacoes: '' });
  });
  it('horários adjacentes pertencem ao mesmo grupo e confirmam exatamente a opção clicada', async () => {
    const opcoes = [horario, '2099-05-11T13:30:00.000Z', '2099-05-11T14:00:00.000Z'];
    api.horarios.mockReturnValue(of(opcoes));
    const { page, harness, elemento } = await abrir(a);
    completar(page); harness.detectChanges();
    const radios = [...elemento.querySelectorAll<HTMLInputElement>('.slots input[type="radio"]')];
    expect(radios).toHaveLength(3);
    for (const indice of [0, 1, 2, 1, 0]) {
      const radio = radios[indice];
      expect(radio.name).toBe('dataHora');
      expect(radio.labels).toHaveLength(1);
      expect(radio.labels![0].querySelectorAll('input')).toHaveLength(1);
      radio.labels![0].click(); harness.detectChanges();
      expect(page.form.controls.dataHora.value).toBe(opcoes[indice]);
      expect(radios.filter(item => item.checked)).toEqual([radio]);
    }
    page.confirmar();
    expect(api.agendar.mock.calls[0][0].dataHora).toBe(opcoes[0]);
  });
  it('respostas de profissionais da unidade anterior são descartadas', async () => {
    const antigo = new Subject<ProfissionalCatalogo[]>();
    api.profissionais.mockImplementation((id: string) => id === a ? antigo : of([profissional(b)]));
    const { page, harness } = await abrir(a);
    expect(page.carregandoProfissionais()).toBe(true);
    page.form.controls.barbearia.setValue(b); await harness.fixture.whenStable();
    antigo.next([profissional(a)]); antigo.complete();
    expect(page.profissionais()).toEqual([profissional(b)]);
    expect(page.carregandoProfissionais()).toBe(false);
  });
  it('respostas antigas de horários não restauram uma seleção invalidada', async () => {
    const antigo = new Subject<string[]>(); api.horarios.mockReturnValue(antigo);
    const { page, harness } = await abrir(a);
    page.form.controls.servico.setValue(s); page.form.controls.barbeiro.setValue(profissional(a)._id); page.form.controls.data.setValue('2099-05-11');
    expect(page.carregandoHorarios()).toBe(true);
    page.form.controls.barbearia.setValue(b); await harness.fixture.whenStable();
    antigo.next([horario]); antigo.complete();
    expect(page.horarios()).toEqual([]); expect(page.form.controls.dataHora.value).toBe('');
  });
  it('mudança de serviço invalida profissional e horários', async () => {
    const { page } = await abrir(a); completar(page);
    page.form.controls.servico.setValue('');
    expect(page.form.controls.barbeiro.value).toBe(''); expect(page.horarios()).toEqual([]);
    expect(page.form.controls.data.disabled).toBe(true);
  });
  it('erro de profissionais é recuperável e não aparece como lista vazia', async () => {
    api.profissionais.mockReturnValue(throwError(() => new Error('Falha')));
    const { page, elemento, harness } = await abrir(a);
    expect(elemento.textContent).toContain('Não foi possível carregar os profissionais.');
    expect(elemento.textContent).not.toContain('Nenhum profissional disponível nesta unidade.');
    api.profissionais.mockReturnValue(of([profissional(a)])); page.carregarProfissionais(); harness.detectChanges();
    expect(page.profissionais()).toEqual([profissional(a)]);
  });
  it('catálogo vazio não permite iniciar fluxo', async () => {
    api.catalogo.mockReturnValue(of({ barbearias: [] }));
    const { page, elemento } = await abrir();
    expect(elemento.textContent).toContain('Nenhuma barbearia disponível.'); expect(page.podeConfirmar()).toBe(false);
  });
  it('catálogo pendente e falha têm estados distintos', async () => {
    const catalogo = new Subject<{ barbearias: BarbeariaPublica[] }>(); api.catalogo.mockReturnValue(catalogo);
    const { elemento, harness } = await abrir();
    expect(elemento.textContent).toContain('Carregando barbearias');
    catalogo.error(new Error('Falha')); harness.detectChanges();
    expect(elemento.textContent).toContain('Não foi possível carregar as barbearias.');
    expect(elemento.textContent).not.toContain('Nenhuma barbearia disponível.');
  });
  it('horários vazios ou com erro não deixam confirmar', async () => {
    api.horarios.mockReturnValue(of([]));
    const { page, elemento, harness } = await abrir(a);
    completar(page); harness.detectChanges();
    expect(elemento.textContent).toContain('Nenhum horário disponível para esta data.');
    expect(page.podeConfirmar()).toBe(false);
    api.horarios.mockReturnValue(throwError(() => new Error('Falha'))); page.buscarHorarios(); harness.detectChanges();
    expect(elemento.textContent).toContain('Não foi possível consultar os horários.');
    expect(page.podeConfirmar()).toBe(false);
  });
});
