import test from 'node:test';
import assert from 'node:assert/strict';
import { Servico } from '../models/Servico.js';

test('schema aplica ativo=true e remove espaços', () => {
  const servico = new Servico({ nome: '  Corte  ', preco: 35, duracao: 30 });
  assert.equal(servico.nome, 'Corte');
  assert.equal(servico.ativo, true);
});

test('schema rejeita duração fracionada', async () => {
  const servico = new Servico({ nome: 'Corte', preco: 35, duracao: 30.5 });
  await assert.rejects(() => servico.validate(), /número inteiro/);
});
