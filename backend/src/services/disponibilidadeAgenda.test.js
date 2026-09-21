import assert from 'node:assert/strict';
import test from 'node:test';
import { intervalosSobrepostos } from './disponibilidadeAgenda.js';

const base = '2026-09-22T14:00:00.000Z';

test('detecta horários com início igual', () => {
  assert.equal(intervalosSobrepostos(base, 30, base, 30), true);
});

test('detecta sobreposição parcial no meio do atendimento', () => {
  assert.equal(intervalosSobrepostos('2026-09-22T14:15:00.000Z', 30, base, 30), true);
});

test('permite atendimento exatamente após o término do anterior', () => {
  assert.equal(intervalosSobrepostos('2026-09-22T14:30:00.000Z', 30, base, 30), false);
});

test('considera a duração completa de serviços longos', () => {
  assert.equal(intervalosSobrepostos(base, 90, '2026-09-22T15:00:00.000Z', 30), true);
});
