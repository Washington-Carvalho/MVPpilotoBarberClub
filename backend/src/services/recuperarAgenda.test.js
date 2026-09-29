import assert from 'node:assert/strict';
import test from 'node:test';
import { recuperarAgenda, planejarReservas } from './recuperarAgenda.js';
import { comTravaAgenda } from './travaAgenda.js';
import { TravaAgenda } from '../models/TravaAgenda.js';

const item = (extras = {}) => ({ _id: 'a', barbeiro: 'b', cliente: 'c', status: 'agendado', dataHora: '2099-05-11T13:00:00Z', servico: { duracao: 30 }, ...extras });
function ambiente(itens = [item()]) {
  const estado = { token: 'interrompida', reservas: ['reserva órfã'], falhar: false, liberacoes: 0 };
  const modelos = {
    TravaAgenda: {
      async findOneAndUpdate(filtro, update) { if (filtro.operacao !== estado.token) return null; estado.token = update.$set.operacao; return { operacao: estado.token }; },
      async deleteOne(filtro) { assert.equal(filtro.operacao, estado.token); estado.token = null; estado.liberacoes++; return { deletedCount: 1 }; }
    },
    Agendamento: { find() { return { populate: async () => itens }; } },
    ReservaAgenda: {
      async deleteMany() { estado.reservas = []; },
      async insertMany(dados) { if (estado.falhar) throw new Error('Falha simulada'); estado.reservas.push(...dados); }
    }
  };
  return { estado, modelos };
}
test('trava adquirida é liberada somente pela operação proprietária', async t => {
  let token;
  t.mock.method(TravaAgenda, 'create', async doc => { token = doc.operacao; });
  t.mock.method(TravaAgenda, 'deleteOne', async filtro => { assert.equal(filtro.operacao, token); return { deletedCount: 1 }; });
  assert.equal(await comTravaAgenda(async () => 42), 42);
  assert.equal(TravaAgenda.deleteOne.mock.callCount(), 1);
});
test('trava concorrente rejeita escritor e não libera trava alheia', async t => {
  t.mock.method(TravaAgenda, 'create', async () => { throw Object.assign(new Error(), { code: 11000 }); });
  t.mock.method(TravaAgenda, 'deleteOne', async () => assert.fail('não deve liberar'));
  await assert.rejects(() => comTravaAgenda(() => assert.fail('não deve executar')), { status: 409 });
});
test('falha desconhecida mantém trava para recuperação explícita', async t => {
  t.mock.method(TravaAgenda, 'create', async () => {});
  t.mock.method(TravaAgenda, 'deleteOne', async () => assert.fail('não deve liberar'));
  await assert.rejects(() => comTravaAgenda(async () => { throw new Error('Resultado incerto'); }));
});
test('recuperação exige confirmação de escritores parados e operação vigente', async () => {
  const { estado, modelos } = ambiente();
  await assert.rejects(() => recuperarAgenda({ operacao: estado.token }, modelos));
  await assert.rejects(() => recuperarAgenda({ operacao: 'errada', confirmarEscritoresParados: true }, modelos));
  assert.equal(estado.token, 'interrompida'); assert.equal(estado.reservas.length, 1);
});
test('recuperação remove reservas órfãs e restaura agendamento persistido sem inventar unidade', async () => {
  const { estado, modelos } = ambiente();
  const r = await recuperarAgenda({ operacao: estado.token, confirmarEscritoresParados: true }, modelos);
  assert.deepEqual(r, { agendamentos: 1, reservas: 30 });
  assert.equal(estado.token, null); assert.equal(estado.liberacoes, 1);
  assert.ok(estado.reservas.every(r => r.agendamento === 'a' && !('barbearia' in r)));
});
test('falha durante reconstrução retém trava e permite retomada explícita', async () => {
  const { estado, modelos } = ambiente(); estado.falhar = true;
  await assert.rejects(() => recuperarAgenda({ operacao: estado.token, confirmarEscritoresParados: true }, modelos));
  assert.ok(estado.token); assert.notEqual(estado.token, 'interrompida'); assert.equal(estado.liberacoes, 0);
  estado.falhar = false;
  await recuperarAgenda({ operacao: estado.token, confirmarEscritoresParados: true }, modelos);
  assert.equal(estado.reservas.length, 30); assert.equal(estado.token, null);
});
test('duas recuperações da mesma operação não executam simultaneamente', async () => {
  const { modelos } = ambiente();
  const resultados = await Promise.allSettled([1, 2].map(() => recuperarAgenda({ operacao: 'interrompida', confirmarEscritoresParados: true }, modelos)));
  assert.equal(resultados.filter(r => r.status === 'fulfilled').length, 1);
});
test('dados incompletos ou conflitos ativos impedem recuperação antes de apagar reservas', async () => {
  for (const itens of [[item({ servico: null })], [item(), item({ _id: 'outro', barbeiro: 'outro' })], [item(), item({ _id: 'outro', cliente: 'outro' })]]) {
    const { estado, modelos } = ambiente(itens);
    await assert.rejects(() => recuperarAgenda({ operacao: estado.token, confirmarEscritoresParados: true }, modelos));
    assert.ok(estado.token); assert.deepEqual(estado.reservas, ['reserva órfã']);
  }
});
test('planejamento ignora cancelados e permite intervalos adjacentes com duração registrada', () => {
  const reservas = planejarReservas([item({ duracaoMinutos: 15 }), item({ _id: 'd', dataHora: '2099-05-11T13:15:00Z' }), item({ status: 'cancelado' })]);
  assert.equal(reservas.length, 45);
});
