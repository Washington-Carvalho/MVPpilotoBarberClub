import assert from 'node:assert/strict';
import test from 'node:test';
import { Barbearia } from './Barbearia.js';

const legado = { nome: 'Unidade de teste', endereco: 'Rua A, 10', bairro: 'Centro', cidade: 'São Paulo', adminEmail: 'gestor@example.test' };

test('documento antigo de barbearia continua válido e recebe defaults de expediente', async () => {
  const unidade = new Barbearia(legado);
  await assert.doesNotReject(() => unidade.validate());
  assert.equal(unidade.endereco, 'Rua A, 10');
  assert.equal(unidade.numero, '');
  assert.equal(unidade.latitude, null);
  assert.equal(unidade.horarioAbertura, '09:00');
  assert.deepEqual([...unidade.diasFuncionamento], [1, 2, 3, 4, 5, 6]);
});

for (const [nome, campos] of [
  ['coordenada isolada', { latitude: -23 }],
  ['latitude fora do limite', { latitude: 91, longitude: 0 }],
  ['longitude fora do limite', { latitude: 0, longitude: 181 }],
  ['horário inválido', { horarioAbertura: '25:00' }],
  ['fechamento antes da abertura', { horarioAbertura: '18:00', horarioFechamento: '09:00' }],
  ['dias repetidos', { diasFuncionamento: [1, 1] }],
  ['sem dias', { diasFuncionamento: [] }],
  ['dia fora do intervalo', { diasFuncionamento: [7] }],
  ['fuso inválido', { timezone: 'Inexistente/Fuso' }],
  ['CEP inválido', { cep: '123' }]
]) {
  test(`barbearia rejeita ${nome}`, async () => {
    await assert.rejects(() => new Barbearia({ ...legado, ...campos }).validate());
  });
}

test('aceita coordenadas zero e mantém o mesmo responsável', async () => {
  const unidade = new Barbearia({ ...legado, latitude: 0, longitude: 0, estado: 'sp' });
  await unidade.validate();
  assert.equal(unidade.estado, 'SP');
  assert.equal(unidade.adminEmail, legado.adminEmail);
});
