import test from 'node:test';
import assert from 'node:assert/strict';
import { periodoMensal, proximoMes } from './periodosAssinatura.js';

test('competência preserva dia âncora entre janeiro, fevereiro e março', () => {
  assert.equal(proximoMes('2027-01-31'), '2027-02-28');
  assert.equal(proximoMes('2027-02-28', 31), '2027-03-31');
  assert.equal(proximoMes('2028-01-31'), '2028-02-29');
  assert.equal(proximoMes('2027-12-31'), '2028-01-31');
});
test('período mensal usa fuso da unidade e limite final exclusivo', () => {
  const p = periodoMensal('2027-01-10', 'America/Sao_Paulo');
  assert.equal(p.inicio.toISOString(), '2027-01-10T03:00:00.000Z');
  assert.equal(p.fim.toISOString(), '2027-02-10T03:00:00.000Z');
  assert.equal(periodoMensal('2027-01-10', 'America/Manaus').inicio.toISOString(), '2027-01-10T04:00:00.000Z');
});
test('período lida com salto de meia-noite no horário de verão', () => {
  assert.equal(periodoMensal('2018-11-04', 'America/Sao_Paulo').inicio.toISOString(), '2018-11-04T03:00:00.000Z');
});
test('período rejeita data, âncora e timezone inválidos', () => {
  assert.throws(() => periodoMensal('2027-02-30', 'America/Sao_Paulo'));
  assert.throws(() => proximoMes('2027-02-28', 32));
  assert.throws(() => periodoMensal('2027-02-28', 'Inexistente/Fuso'));
});
