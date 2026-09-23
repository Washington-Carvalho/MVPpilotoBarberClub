import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import { Barbearia } from '../models/Barbearia.js';
import { Barbeiro } from '../models/Barbeiro.js';
import { catalogo } from './catalogoController.js';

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

test('catálogo vazio não dispara consulta de equipe', async t => {
  t.mock.method(Barbearia, 'find', () => ({ select: () => ({ sort: async () => [] }) }));
  const contagem = t.mock.method(Barbeiro, 'aggregate', async () => []);
  await catalogo({}, { json: valor => assert.deepEqual(valor, { barbearias: [] }) }, erro => { throw erro; });
  assert.equal(contagem.mock.callCount(), 0);
});
