import assert from 'node:assert/strict';
import test from 'node:test';
import { ProgramaFidelidade } from '../models/ProgramaFidelidade.js';
import { MovimentoFidelidade } from '../models/MovimentoFidelidade.js';
import { inicializarFidelidade } from './inicializarFidelidade.js';

test('inicialização aguarda os índices únicos antes de liberar operações', async t => {
  let concluir;
  t.mock.method(ProgramaFidelidade, 'createIndexes', async () => []);
  t.mock.method(MovimentoFidelidade, 'createIndexes', () => new Promise(resolve => { concluir = resolve; }));
  let pronta = false;
  const operacao = inicializarFidelidade().then(() => { pronta = true; });
  await Promise.resolve(); assert.equal(pronta, false);
  concluir([]); await operacao; assert.equal(pronta, true);
});

test('falha de índice impede inicialização, sem apagar ou corrigir dados automaticamente', async t => {
  t.mock.method(ProgramaFidelidade, 'createIndexes', async () => []);
  t.mock.method(MovimentoFidelidade, 'createIndexes', async () => { throw new Error('Índice indisponível'); });
  await assert.rejects(inicializarFidelidade, /Índice indisponível/);
});
