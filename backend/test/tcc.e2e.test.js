import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mongoIsolado } from '../support/mongoIsolado.js';
import { configurarAcessoDemo, dadosDemonstracao } from '../support/dadosDemonstracao.js';

test('TCC ponta a ponta HTTP: cliente, profissional e gestor com banco descartável', async t => {
  const senha = randomBytes(24).toString('hex'); configurarAcessoDemo(senha);
  await mongoIsolado(t);
  const dados = await dadosDemonstracao({ comAssinaturas: true });
  const { default: app } = await import('../src/app.js');
  const { partesLocais } = await import('../src/services/tempoAgenda.js');
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const tokens = {};
  async function api(path, papel, method = 'GET', body, esperado = 200) {
    const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(papel ? { Authorization: `Bearer ${tokens[papel]}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const result = await res.json(); assert.equal(res.status, esperado, `${method} ${path}: ${result.mensagem ?? res.status}`); return result;
  }
  async function entrar(papel) { const res = await api('/auth/login', null, 'POST', { email: `${papel}@demo.example.test`, senha }); tokens[papel] = res.token; }
  await t.test('autentica os quatro perfis com configuração explícita', async () => { for (const papel of ['cliente', 'barbeiro', 'admin', 'recepcao']) await entrar(papel); });
  const unidade = String(dados.unidades[0]._id), profissional = String(dados.profissional._id), servico = String(dados.servico._id);
  let reserva;
  await t.test('cliente escolhe unidade, serviço, profissional, data e horário e consulta reserva', async () => {
    const catalogo = await api('/portal/catalogo', 'cliente'); assert.ok(JSON.stringify(catalogo).includes(unidade));
    const profissionais = await api(`/portal/catalogo/${unidade}/barbeiros`, 'cliente'); assert.ok(JSON.stringify(profissionais).includes(profissional));
    const perfil = await api('/portal/cliente?visao=agendar', 'cliente'); assert.ok(perfil.servicos.some(s => s._id === servico));
    const data = partesLocais(new Date(Date.now() + 86400000), dados.unidades[0].timezone).data;
    const horarios = await api(`/portal/cliente/horarios?barbearia=${unidade}&barbeiro=${profissional}&servico=${servico}&data=${data}`, 'cliente'); assert.ok(horarios.length > 0);
    reserva = await api('/portal/cliente/agendamentos', 'cliente', 'POST', { barbearia: unidade, barbeiro: profissional, servico, dataHora: horarios[0] }, 201);
    const agenda = await api('/portal/cliente?visao=agenda', 'cliente'); assert.ok(agenda.agendamentos.some(a => a._id === reserva._id));
    await api('/portal/cliente/agendamentos', 'cliente', 'POST', { barbearia: unidade, barbeiro: profissional, servico, dataHora: horarios[0] }, 409);
  });
  await t.test('profissional confirma, inicia e conclui; cliente recebe crédito único', async () => {
    await api(`/portal/barbeiro/agendamentos/${reserva._id}/status`, 'barbeiro', 'PATCH', { status: 'confirmado' });
    // Avança somente Date neste processo de teste; não altera data persistida nem produção.
    t.mock.timers.enable({ apis: ['Date'], now: new Date(reserva.dataHora) });
    for (const papel of ['cliente', 'barbeiro', 'admin']) await entrar(papel);
    const data = partesLocais(new Date(), dados.unidades[0].timezone).data;
    const agenda = await api(`/portal/barbeiro?data=${data}`, 'barbeiro'); assert.ok(JSON.stringify(agenda).includes(reserva._id));
    await api(`/portal/barbeiro/agendamentos/${reserva._id}/status`, 'barbeiro', 'PATCH', { status: 'em_atendimento' });
    await api(`/portal/barbeiro/agendamentos/${reserva._id}/status`, 'barbeiro', 'PATCH', { status: 'concluido' });
    await api(`/portal/barbeiro/agendamentos/${reserva._id}/status`, 'barbeiro', 'PATCH', { status: 'concluido' }, 400);
    const historico = await api('/portal/cliente/historico', 'cliente'); assert.ok(JSON.stringify(historico).includes(reserva._id));
    const fidelidade = await api(`/fidelidade/${unidade}/minha`, 'cliente'); assert.equal(fidelidade.saldo, 3);
  });
  let contrato;
  await t.test('cliente solicita plano e gestor registra pagamento manual; benefícios e dashboard atualizam', async () => {
    const planos = await api(`/assinaturas/${unidade}/planos`, 'cliente');
    const plano = planos.itens[0];
    contrato = await api(`/assinaturas/${unidade}/assinaturas`, 'cliente', 'POST', { plano: plano.plano, versao: plano.versao, referencia: randomUUID() });
    const unidades = await api('/barbearias', 'admin'); assert.ok(JSON.stringify(unidades).includes(unidade));
    const equipe = await api('/barbeiros', 'admin'); assert.ok(equipe.some(p => p._id === profissional));
    await api(`/barbeiros/${profissional}`, 'admin', 'PUT', { especialidades: 'Corte demonstrativo' });
    const lista = await api(`/assinaturas/${unidade}/assinaturas`, 'admin'); assert.ok(lista.itens.some(a => a._id === contrato._id));
    const detalhe = await api(`/assinaturas/${unidade}/assinaturas/${contrato._id}`, 'admin');
    await api(`/assinaturas/${unidade}/assinaturas/${contrato._id}/pagamentos`, 'admin', 'POST', { referencia: randomUUID(), valorCentavos: 6000, metodo: 'dinheiro', dataPagamento: new Date().toISOString(), inicio: detalhe.proximoInicio, revisao: contrato.revisao });
    const beneficio = await api(`/assinaturas/${unidade}/assinaturas/${contrato._id}`, 'cliente'); assert.equal(beneficio.statusEfetivo, 'ativa'); assert.equal(beneficio.beneficios.length, 1);
    // Uma assinatura paga da demonstração + a assinatura do cliente deste fluxo.
    const dashboard = await api(`/dashboard?unidade=${unidade}&periodo=hoje`, 'admin'); assert.equal(dashboard.assinaturas.ativas, 2); assert.equal(dashboard.agendamentos.porStatus.concluido, 1);
  });
  await t.test('nega acesso, parâmetros inválidos e mostra resultado vazio sem consultar terceiros', async () => {
    await api('/dashboard', 'cliente', 'GET', undefined, 403);
    await api('/portal/barbeiro', 'cliente', 'GET', undefined, 403);
    await api('/dashboard?unidade=invalida', 'admin', 'GET', undefined, 400);
    await api(`/fidelidade/${unidade}/minha?cliente=outro`, 'cliente', 'GET', undefined, 400);
    const vazio = await api(`/dashboard?unidade=${dados.unidades[2]._id}&periodo=hoje`, 'admin'); assert.equal(vazio.agendamentos.total, 0);
  });
});
