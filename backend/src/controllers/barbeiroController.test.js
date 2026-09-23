import assert from 'node:assert/strict';
import test from 'node:test';
import { Barbearia } from '../models/Barbearia.js';
import { Barbeiro } from '../models/Barbeiro.js';
import { atualizar, criar, excluir } from './barbeiroController.js';

const unidade = '000000000000000000000001';
const estrangeira = '000000000000000000000002';
const usuario = { perfil: 'admin', email: 'gestor@example.test' };
const resposta = () => ({ codigo: 200, status(valor) { this.codigo = valor; return this; }, json() { return this; } });

test('criação de profissional em unidade alheia não grava', async t => {
  t.mock.method(Barbearia, 'exists', async filtro => {
    assert.equal(filtro.adminEmail, usuario.email);
    assert.equal(filtro._id, estrangeira);
    return null;
  });
  const gravar = t.mock.method(Barbeiro, 'create', async () => null);
  const res = resposta();
  await criar({ usuario, body: { nome: 'Tentativa', barbearia: estrangeira } }, res, erro => { throw erro; });
  assert.equal(res.codigo, 400);
  assert.equal(gravar.mock.callCount(), 0);
});

test('alteração e exclusão de profissional exigem unidade autorizada no filtro da escrita', async t => {
  t.mock.method(Barbearia, 'distinct', async () => [unidade]);
  t.mock.method(Barbeiro, 'findOneAndUpdate', filtro => {
    assert.deepEqual(filtro.barbearia, { $in: [unidade] });
    assert.equal(filtro._id, 'profissional-alheio');
    return { populate: async () => null };
  });
  t.mock.method(Barbeiro, 'findOneAndDelete', async filtro => {
    assert.deepEqual(filtro.barbearia, { $in: [unidade] });
    assert.equal(filtro._id, 'profissional-alheio');
    return null;
  });
  const req = { usuario, params: { id: 'profissional-alheio' }, body: { nome: 'Tentativa' } };
  const edicao = resposta(), exclusao = resposta();
  await atualizar(req, edicao, erro => { throw erro; });
  await excluir(req, exclusao, erro => { throw erro; });
  assert.equal(edicao.codigo, 404);
  assert.equal(exclusao.codigo, 404);
});

test('transferência para unidade não administrada é recusada antes da escrita', async t => {
  t.mock.method(Barbearia, 'exists', async () => null);
  const gravar = t.mock.method(Barbeiro, 'findOneAndUpdate', () => null);
  const res = resposta();
  await atualizar({ usuario, params: { id: 'profissional-proprio' }, body: { barbearia: estrangeira } }, res, erro => { throw erro; });
  assert.equal(res.codigo, 400);
  assert.equal(gravar.mock.callCount(), 0);
});
