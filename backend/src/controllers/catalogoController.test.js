import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import { Barbearia } from '../models/Barbearia.js';
import { Barbeiro } from '../models/Barbeiro.js';
import { catalogo, profissionaisDaUnidade } from './catalogoController.js';

test('catálogo filtra ativas, conta equipe em lote e não expõe administração', async t => {
  const unidade = { _id: new mongoose.Types.ObjectId(), nome: 'Centro', ativo: true, adminEmail: 'privado@example.test', recepcaoEmails: ['privado@example.test'], expedienteObservacoes: 'Interno', campoFuturoPrivado: 'Nunca retornar' };
  t.mock.method(Barbearia, 'find', filtro => {
    assert.deepEqual(filtro, { ativo: true });
    return { select: campos => {
      assert.ok(!campos.includes('adminEmail'));
      assert.ok(!campos.includes('recepcaoEmails'));
      return { sort: async () => [unidade] };
    } };
  });
  const contagem = t.mock.method(Barbeiro, 'aggregate', async pipeline => {
    assert.deepEqual(pipeline[0].$match, { barbearia: { $in: [unidade._id] }, ativo: true });
    return [{ _id: unidade._id, quantidade: 2 }];
  });
  let resultado;
  await catalogo({}, { json: valor => { resultado = valor; } }, erro => { throw erro; });
  assert.equal(resultado.barbearias[0].nome, 'Centro');
  assert.equal(resultado.barbearias[0].quantidadeBarbeiros, 2);
  for (const campo of ['adminEmail', 'recepcaoEmails', 'expedienteObservacoes', 'campoFuturoPrivado']) assert.equal(resultado.barbearias[0][campo], undefined);
  assert.equal(contagem.mock.callCount(), 1);
});

test('consulta somente profissionais ativos da unidade e projeta apenas dados públicos', async t => {
  const unidade = new mongoose.Types.ObjectId();
  t.mock.method(Barbearia, 'findOne', filtro => {
    assert.deepEqual(filtro, { _id: String(unidade), ativo: true });
    return { select: async () => ({ _id: unidade }) };
  });
  t.mock.method(Barbeiro, 'find', filtro => {
    assert.deepEqual(filtro, { barbearia: unidade, ativo: true });
    return { select: () => ({ sort: async () => [{ _id: 'profissional', nome: 'Profissional', especialidades: 'Corte', barbearia: unidade, email: 'privado@example.test', telefone: 'privado' }] }) };
  });
  await profissionaisDaUnidade({ params: { barbearia: String(unidade) } }, { json: resposta => {
    assert.equal(resposta.length, 1);
    assert.equal(resposta[0].barbearia, unidade);
    assert.equal(resposta[0].email, undefined);
    assert.equal(resposta[0].telefone, undefined);
  } }, erro => { throw erro; });
});

test('unidade inativa ou inexistente não permite consultar equipe', async t => {
  t.mock.method(Barbearia, 'findOne', () => ({ select: async () => null }));
  const equipe = t.mock.method(Barbeiro, 'find', () => { throw new Error('Não deve consultar.'); });
  const res = { status(codigo) { assert.equal(codigo, 404); return this; }, json() {} };
  await profissionaisDaUnidade({ params: { barbearia: String(new mongoose.Types.ObjectId()) } }, res, erro => { throw erro; });
  assert.equal(equipe.mock.callCount(), 0);
});

test('ID de unidade malformado retorna 400 sem consulta', async t => {
  const consulta = t.mock.method(Barbearia, 'findOne', () => { throw new Error('Não deve consultar.'); });
  const res = { status(codigo) { assert.equal(codigo, 400); return this; }, json() {} };
  await profissionaisDaUnidade({ params: { barbearia: 'principal' } }, res, erro => { throw erro; });
  assert.equal(consulta.mock.callCount(), 0);
});

test('unidade ativa sem profissionais retorna lista vazia', async t => {
  const id = new mongoose.Types.ObjectId();
  t.mock.method(Barbearia, 'findOne', () => ({ select: async () => ({ _id: id }) }));
  t.mock.method(Barbeiro, 'find', () => ({ select: () => ({ sort: async () => [] }) }));
  await profissionaisDaUnidade({ params: { barbearia: String(id) } }, { json: valor => assert.deepEqual(valor, []) }, erro => { throw erro; });
});

test('catálogo vazio não dispara consulta de equipe', async t => {
  t.mock.method(Barbearia, 'find', () => ({ select: () => ({ sort: async () => [] }) }));
  const contagem = t.mock.method(Barbeiro, 'aggregate', async () => []);
  await catalogo({}, { json: valor => assert.deepEqual(valor, { barbearias: [] }) }, erro => { throw erro; });
  assert.equal(contagem.mock.callCount(), 0);
});
