import assert from 'node:assert/strict';
import test from 'node:test';
import { simularAgenda } from '../../support/agendaMemoria.js';
import { salvarAgendamento, mudarStatus } from './operacoesAgenda.js';
import { Barbeiro } from '../models/Barbeiro.js';
import { Agendamento } from '../models/Agendamento.js';
import { STATUS_ATIVOS } from './disponibilidadeAgenda.js';
import { planejarReservas } from './recuperarAgenda.js';

async function preparar(t) {
  const f = simularAgenda(t);
  const item = await salvarAgendamento({ usuario: f.usuario, cliente: f.cliente, body: f.body() });
  const usuario = { perfil: 'barbeiro', email: 'profissional@example.test' };
  t.mock.method(Barbeiro, 'find', () => ({ limit: async () => [{ _id: f.profissional, barbearia: f.unidade, email: usuario.email }] }));
  t.mock.method(Agendamento, 'exists', async () => null);
  const alterar = status => mudarStatus({ usuario, id: String(item._id), status, pessoal: true });
  return { ...f, item, usuarioProfissional: usuario, alterar };
}
test('início e conclusão registram timestamps; reservas permanecem até concluir', async t => {
  const f = await preparar(t); t.mock.method(Date, 'now', () => Date.parse(f.item.dataHora) + 60000);
  const iniciado = await f.alterar('em_atendimento');
  assert.equal(iniciado.status, 'em_atendimento'); assert.ok(iniciado.iniciadoEm); assert.equal(f.reservas.length, 30);
  assert.ok(STATUS_ATIVOS.includes(iniciado.status)); assert.equal(planejarReservas([iniciado]).length, 30);
  const concluido = await f.alterar('concluido');
  assert.equal(concluido.status, 'concluido'); assert.ok(concluido.concluidoEm); assert.equal(f.reservas.length, 0);
  assert.equal(concluido.iniciadoEm.toISOString(), iniciado.iniciadoEm.toISOString());
  await assert.rejects(() => f.alterar('concluido'), { status: 400 });
});
test('confirmado mantém significado de reserva e precisa ser iniciado para concluir', async t => {
  const f = await preparar(t); await f.alterar('confirmado');
  await assert.rejects(() => f.alterar('concluido'), { status: 400 });
  t.mock.method(Date, 'now', () => Date.parse(f.item.dataHora)); await f.alterar('em_atendimento');
  assert.equal((await f.alterar('concluido')).status, 'concluido');
});
test('não inicia atendimento futuro', async t => { const f = await preparar(t); await assert.rejects(() => f.alterar('em_atendimento'), { status: 422 }); });
test('cancelado não pode ser iniciado nem concluído', async t => {
  const f = await preparar(t); await f.alterar('cancelado');
  for (const status of ['em_atendimento', 'concluido', 'confirmado']) await assert.rejects(() => f.alterar(status), { status: 400 });
});
test('em atendimento não pode ser cancelado, remarcado nem iniciado duas vezes', async t => {
  const f = await preparar(t); t.mock.method(Date, 'now', () => Date.parse(f.item.dataHora));
  await f.alterar('em_atendimento');
  for (const status of ['cancelado', 'em_atendimento', 'confirmado']) await assert.rejects(() => f.alterar(status), { status: 400 });
  await assert.rejects(() => salvarAgendamento({ usuario: f.usuario, cliente: f.cliente, body: f.body(), id: String(f.item._id) }), { status: 400 });
});
test('gestor-profissional não usa privilégio administrativo no endpoint pessoal', async t => {
  const f = await preparar(t);
  t.mock.method(Barbeiro, 'find', () => ({ limit: async () => [{ _id: f.outroProfissional, barbearia: f.unidade }] }));
  await assert.rejects(() => mudarStatus({ usuario: { perfil: 'admin', email: 'gestor@example.test' }, id: String(f.item._id), status: 'em_atendimento', pessoal: true }), { status: 404 });
});
test('atendimento de unidade diferente do vínculo pessoal é recusado', async t => {
  const f = await preparar(t);
  t.mock.method(Barbeiro, 'find', () => ({ limit: async () => [{ _id: f.profissional, barbearia: f.outraUnidade }] }));
  await assert.rejects(() => f.alterar('cancelado'), { status: 404 });
});
test('não permite iniciar dois atendimentos simultâneos para cliente ou profissional', async t => {
  const f = await preparar(t); t.mock.method(Date, 'now', () => Date.parse(f.item.dataHora));
  t.mock.method(Agendamento, 'exists', async filtro => { assert.equal(filtro.status, 'em_atendimento'); assert.equal(filtro.$or.length, 2); return { _id: f.outroCliente }; });
  await assert.rejects(() => f.alterar('em_atendimento'), { status: 409 });
});
test('não é possível concluir por meio de remarcação ou criação administrativa', async t => {
  const f = await preparar(t);
  for (const id of [undefined, String(f.item._id)]) await assert.rejects(() => salvarAgendamento({ usuario: f.usuario, cliente: f.cliente, body: { ...f.body(), status: 'concluido' }, id }), { status: 400 });
});
test('legado sem unidade continua operável pelo profissional correto', async t => {
  const f = await preparar(t); f.agendas.get(String(f.item._id)).barbearia = null;
  t.mock.method(Date, 'now', () => Date.parse(f.item.dataHora));
  assert.equal((await f.alterar('em_atendimento')).barbearia, null); await f.alterar('concluido');
});

test('profissional não inicia nem conclui atendimento de outro profissional', async t => {
  const f = await preparar(t);
  t.mock.method(Barbeiro, 'findOne', async () => null);
  for (const status of ['em_atendimento', 'concluido']) {
    await assert.rejects(() => f.alterar(status), { status: 404 });
  }
  assert.equal(f.agendas.get(String(f.item._id)).status, 'agendado');
});
