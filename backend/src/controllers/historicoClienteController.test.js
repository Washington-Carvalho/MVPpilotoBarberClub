import assert from 'node:assert/strict';
import test from 'node:test';
import { Cliente } from '../models/Cliente.js';
import { Agendamento } from '../models/Agendamento.js';
import { historicoCliente } from './historicoClienteController.js';
const usuario = { email: 'proprio@example.test', perfil: 'cliente' };

test('histórico restringe ao cliente da sessão, ordena e pagina sem vazar observações', async t => {
  t.mock.method(Cliente, 'findOne', async filtro => { assert.deepEqual(filtro, { email: usuario.email, ativo: true }); return { _id: 'proprio' }; });
  const itens = [{ _id: 'legado', barbearia: null, status: 'cancelado' }, { _id: '2' }, { _id: 'extra' }];
  const query = {
    select: campos => { assert.ok(!campos.includes('historico')); assert.ok(!campos.includes('observacoes')); return query; },
    populate: () => query,
    sort: ordem => { assert.deepEqual(ordem, { dataHora: -1, _id: -1 }); return query; },
    skip: n => { assert.equal(n, 2); return query; },
    limit: async n => { assert.equal(n, 3); return itens; }
  };
  t.mock.method(Agendamento, 'find', filtro => {
    assert.equal(filtro.cliente, 'proprio');
    assert.deepEqual(filtro.$or[0], { status: { $in: ['concluido', 'cancelado'] } });
    assert.ok(filtro.$or[1].dataHora.$lt instanceof Date); return query;
  });
  let resultado;
  await historicoCliente({ usuario, query: { pagina: '2', limite: '2', cliente: 'outro' } }, { json: r => { resultado = r; } }, e => { throw e; });
  assert.deepEqual(resultado, { itens: itens.slice(0, 2), pagina: 2, limite: 2, temProxima: true });
  assert.equal(resultado.itens[0].barbearia, null);
});
test('histórico vazio responde página sem próximo lote', async t => {
  t.mock.method(Cliente, 'findOne', async () => ({ _id: 'proprio' }));
  const q = { select: () => q, populate: () => q, sort: () => q, skip: () => q, limit: async () => [] };
  t.mock.method(Agendamento, 'find', () => q);
  await historicoCliente({ usuario, query: {} }, { json: r => { assert.deepEqual(r.itens, []); assert.equal(r.temProxima, false); } }, e => { throw e; });
});
test('paginação rejeita limites e páginas excessivos antes de consultar banco', async () => {
  for (const query of [{ pagina: '0' }, { pagina: '9007199254740991', limite: '50' }, { limite: '51' }, { limite: '-1' }, { pagina: 'abc' }]) {
    let erro; await historicoCliente({ usuario, query }, {}, e => { erro = e; }); assert.equal(erro.status, 400);
  }
});
test('cliente sem perfil não obtém histórico', async t => {
  t.mock.method(Cliente, 'findOne', async () => null);
  let erro; await historicoCliente({ usuario, query: {} }, {}, e => { erro = e; }); assert.equal(erro.status, 404);
});
