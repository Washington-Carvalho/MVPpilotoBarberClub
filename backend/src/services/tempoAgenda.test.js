import assert from 'node:assert/strict';
import test from 'node:test';
import { expedienteDaData, gerarHorarios, instantesLocais, partesLocais, validarData, validarExpediente } from './tempoAgenda.js';
const unidade = { horarioAbertura: '08:00', horarioFechamento: '18:00', diasFuncionamento: [1, 2, 3, 4, 5, 6], timezone: 'America/Sao_Paulo' };
const agora = Date.parse('2026-09-01T00:00:00Z');
for (const [nome, data, duracao] of [
  ['antes da abertura', '2026-09-28T10:30:00Z', 30],
  ['depois do fechamento', '2026-09-28T22:00:00Z', 30],
  ['serviço ultrapassa fechamento', '2026-09-28T20:30:00Z', 60],
  ['domingo fechado', '2026-10-04T15:00:00Z', 30]
]) test(nome, () => assert.throws(() => validarExpediente(unidade, data, duracao, agora), { status: 422 }));
test('aceita abertura e término exatamente no fechamento', () => {
  assert.equal(validarExpediente(unidade, '2026-09-28T20:00:00Z', 60, agora).fim.toISOString(), '2026-09-28T21:00:00.000Z');
  assert.ok(validarExpediente(unidade, '2026-09-28T11:00:00Z', 30, agora));
});
test('geração respeita duração, expediente e dia fechado', () => {
  const h = gerarHorarios(unidade, '2026-09-28', 60, agora);
  assert.equal(h[0], '2026-09-28T11:00:00.000Z');
  assert.equal(h.at(-1), '2026-09-28T20:00:00.000Z');
  assert.throws(() => gerarHorarios(unidade, '2026-10-04', 30, agora), { status: 422 });
});
test('timezone de Manaus difere de São Paulo, sem usar timezone do processo', () => {
  const outra = { ...unidade, timezone: 'America/Manaus' };
  assert.equal(gerarHorarios(outra, '2026-09-28', 60, agora)[0], '2026-09-28T12:00:00.000Z');
  assert.equal(partesLocais('2026-09-29T02:30:00Z', outra.timezone).data, '2026-09-28');
});
test('DST: não inventa hora inexistente e preserva ambas as horas repetidas', () => {
  assert.deepEqual(instantesLocais('2026-03-08', '02:30', 'America/New_York'), []);
  assert.deepEqual(instantesLocais('2026-11-01', '01:30', 'America/New_York').map(x => x.toISOString()), ['2026-11-01T05:30:00.000Z', '2026-11-01T06:30:00.000Z']);
});
test('datas inválidas e fuso inválido são recusados', () => {
  for (const data of ['2026-02-30', '2026-13-01', 'amanhã']) assert.throws(() => validarData(data), { status: 400 });
  assert.throws(() => expedienteDaData({ ...unidade, timezone: 'invalido' }, '2026-09-28'), { status: 400 });
});
test('legados usam os defaults declarados no schema sem persistência', () => assert.equal(expedienteDaData({}, '2026-09-28').inicio.toISOString(), '2026-09-28T12:00:00.000Z'));
test('antecedência e precisão são iguais na validação de nova reserva', () => {
  assert.throws(() => validarExpediente(unidade, '2026-09-28T11:00:30Z', 30, agora), { status: 400 });
  assert.throws(() => validarExpediente(unidade, '2026-09-28T11:00:00Z', 30, Date.parse('2026-09-28T10:01:00Z')), { status: 422 });
});
