import assert from 'node:assert/strict';
import test from 'node:test';
import { simularAgenda } from '../../support/agendaMemoria.js';
import { salvarAgendamento, mudarStatus } from './operacoesAgenda.js';
import { MENSAGEM_CONFLITO_CLIENTE } from './disponibilidadeAgenda.js';
import { Barbeiro } from '../models/Barbeiro.js';
import { Barbearia } from '../models/Barbearia.js';
const salvar = (f, body = f.body(), id) => salvarAgendamento({ usuario: f.usuario, cliente: f.cliente, body, id });

test('profissional não altera atendimento de outro profissional', async t => {
  const f = simularAgenda(t), original = await salvar(f);
  t.mock.method(Barbeiro, 'findOne', async filtro => {
    assert.equal(String(filtro._id), String(original.barbeiro));
    assert.equal(filtro.email, 'outro@example.test'); assert.equal(filtro.ativo, true); return null;
  });
  await assert.rejects(() => mudarStatus({ usuario: { perfil: 'barbeiro', email: 'outro@example.test' }, id: String(original._id), status: 'confirmado' }), { status: 404 });
  assert.equal(f.agendas.get(String(original._id)).status, 'agendado'); assert.equal(f.reservas.length, 30);
});
test('gestor não remarca nem cancela atendimento de unidade que não administra', async t => {
  const f = simularAgenda(t), original = await salvar(f);
  t.mock.method(Barbearia, 'exists', async filtro => { assert.equal(String(filtro._id), String(original.barbearia)); return null; });
  const params = { usuario: { perfil: 'admin', email: 'outro@example.test' }, cliente: f.cliente, id: String(original._id) };
  await assert.rejects(() => salvarAgendamento({ ...params, body: { ...f.body(), versao: original.updatedAt.toISOString() } }), { status: 404 });
  await assert.rejects(() => mudarStatus({ ...params, status: 'cancelado' }), { status: 404 });
  assert.equal(f.agendas.get(String(original._id)).status, 'agendado'); assert.equal(f.reservas.length, 30);
});

test('conflito do cliente entre unidades/profissionais impede sobreposição parcial', async t => {
  const f = simularAgenda(t); await salvar(f);
  await assert.rejects(() => salvar(f, { ...f.body('2099-05-11T13:15:00Z'), barbearia: String(f.outraUnidade), barbeiro: String(f.outroProfissional) }), { status: 409, message: MENSAGEM_CONFLITO_CLIENTE });
  assert.equal(f.agendas.size, 1);
});
test('conflito do profissional entre clientes é preservado', async t => {
  const f = simularAgenda(t); await salvar(f);
  await assert.rejects(() => salvarAgendamento({ usuario: f.usuario, cliente: f.outroCliente, body: f.body('2099-05-11T13:15:00Z') }), { status: 409 });
});
test('cancelado não bloqueia cliente nem profissional; libera reservas', async t => {
  const f = simularAgenda(t), original = await salvar(f);
  await mudarStatus({ usuario: f.usuario, cliente: f.cliente, id: String(original._id), status: 'cancelado' });
  assert.equal(f.reservas.length, 0);
  await salvar(f); assert.equal(f.agendas.size, 2);
});
test('requisições concorrentes não confirmam duas reservas', async t => {
  const f = simularAgenda(t);
  const resultados = await Promise.allSettled([salvar(f), salvar(f)]);
  assert.equal(resultados.filter(x => x.status === 'fulfilled').length, 1);
  assert.equal(resultados.find(x => x.status === 'rejected').reason.status, 409);
  assert.equal(f.agendas.size, 1); assert.equal(f.reservas.length, 30); assert.equal(f.travas.size, 0);
});
test('remarcação válida muda unidade sem duplicar documento e registra data anterior', async t => {
  const f = simularAgenda(t), original = await salvar(f);
  const novo = await salvar(f, { ...f.body('2099-05-11T14:00:00Z'), barbearia: String(f.outraUnidade), barbeiro: String(f.outroProfissional), versao: original.updatedAt.toISOString() }, String(original._id));
  assert.equal(f.agendas.size, 1); assert.equal(String(novo.barbearia), String(f.outraUnidade));
  assert.equal(novo.historico.at(-1).acao, 'remarcado');
  assert.equal(novo.historico.at(-1).dataAnterior.toISOString(), original.dataHora.toISOString());
  assert.equal(f.reservas.length, 30);
  assert.ok(f.reservas.every(x => String(x.barbeiro) === String(f.outroProfissional)));
});
test('remarcação não conflita consigo mesma, incluindo interseção de minutos', async t => {
  const f = simularAgenda(t), original = await salvar(f);
  const novo = await salvar(f, { ...f.body('2099-05-11T13:15:00Z'), versao: original.updatedAt.toISOString() }, String(original._id));
  assert.equal(novo.dataHora.toISOString(), '2099-05-11T13:15:00.000Z'); assert.equal(f.reservas.length, 30);
});
test('remarcação em conflito preserva documento e reservas originais', async t => {
  const f = simularAgenda(t), original = await salvar(f);
  await salvar(f, f.body('2099-05-11T14:00:00Z'));
  await assert.rejects(() => salvar(f, { ...f.body('2099-05-11T14:00:00Z'), versao: original.updatedAt.toISOString() }, String(original._id)), { status: 409 });
  assert.equal(f.agendas.get(String(original._id)).dataHora.toISOString(), original.dataHora.toISOString());
  assert.equal(f.reservas.length, 60);
});
test('falha de escrita sem confirmação preserva intervalo anterior e mantém trava para inspeção', async t => {
  const f = simularAgenda(t), original = await salvar(f);
  f.config.falharEscrita = true;
  await assert.rejects(() => salvar(f, { ...f.body('2099-05-11T14:00:00Z'), versao: original.updatedAt.toISOString() }, String(original._id)));
  assert.equal(f.agendas.get(String(original._id)).dataHora.toISOString(), original.dataHora.toISOString());
  assert.equal(f.reservas.length, 30);
  assert.ok(f.reservas.every(x => x.minuto.getTime() < Date.parse('2099-05-11T13:30:00Z')));
  assert.equal(f.travas.size, 1);
});
test('resposta de escrita perdida reconhece marcador e finaliza sem desfazer reserva confirmada', async t => {
  const f = simularAgenda(t); f.config.falharDepoisDeGravar = true;
  const item = await salvar(f);
  assert.ok(item); assert.equal(f.agendas.size, 1); assert.equal(f.reservas.length, 30); assert.equal(f.travas.size, 0);
});
test('falha de limpeza retém trava sem permitir novo escritor', async t => {
  const f = simularAgenda(t); f.config.falharCompensacao = true;
  await assert.rejects(() => salvar(f));
  assert.equal(f.travas.size, 1);
  await assert.rejects(() => salvar(f, f.body('2099-05-11T14:00:00Z')), { status: 409 });
});
test('cliente não remarca nem cancela agendamento de outro cliente', async t => {
  const f = simularAgenda(t), original = await salvar(f);
  const params = { usuario: f.usuario, cliente: f.outroCliente, id: String(original._id) };
  await assert.rejects(() => salvarAgendamento({ ...params, body: { ...f.body(), versao: original.updatedAt.toISOString() } }), { status: 404 });
  await assert.rejects(() => mudarStatus({ ...params, status: 'cancelado' }), { status: 404 });
});
test('versão desatualizada não sobrescreve remarcação anterior', async t => {
  const f = simularAgenda(t), original = await salvar(f);
  const body = { ...f.body('2099-05-11T14:00:00Z'), versao: original.updatedAt.toISOString() };
  await salvar(f, body, String(original._id));
  await assert.rejects(() => salvar(f, { ...body, dataHora: '2099-05-11T15:00:00Z' }, String(original._id)), { status: 409 });
});
test('novo atendimento conserva duração e preço mesmo após edição do serviço', async t => {
  const f = simularAgenda(t), original = await salvar(f);
  f.cadastroServico.duracao = 15; f.cadastroServico.preco = 50;
  await assert.rejects(() => salvar(f, f.body('2099-05-11T13:20:00Z')), { status: 409 });
  assert.equal(original.duracaoMinutos, 30); assert.equal(original.precoRegistrado, 35);
});
