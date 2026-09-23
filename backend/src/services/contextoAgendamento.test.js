import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import { Barbeiro } from '../models/Barbeiro.js';
import { Barbearia } from '../models/Barbearia.js';
import { contextoAgendamento, unidadeAtiva } from './contextoAgendamento.js';

const unidade = new mongoose.Types.ObjectId(), profissional = new mongoose.Types.ObjectId();
const usuario = { perfil: 'cliente', email: 'cliente@example.test' };
function simular(t, ativo = true) {
  t.mock.method(Barbeiro, 'findOne', filtro => {
    assert.deepEqual(filtro, { _id: String(profissional), ativo: true });
    return { select: async () => ({ _id: profissional, barbearia: unidade }) };
  });
  t.mock.method(Barbearia, 'findOne', filtro => {
    assert.deepEqual(filtro, { _id: String(unidade), ativo: true });
    return { select: async () => ativo ? { _id: unidade } : null };
  });
}
test('deriva unidade do cadastro profissional após validar a seleção', async t => {
  simular(t);
  assert.deepEqual(await contextoAgendamento({ barbearia: String(unidade), barbeiro: String(profissional), usuario }), { barbearia: unidade, barbeiro: profissional });
});
test('rejeita unidade A combinada com profissional B', async t => {
  simular(t);
  await assert.rejects(() => contextoAgendamento({ barbearia: String(new mongoose.Types.ObjectId()), barbeiro: String(profissional), usuario }), { status: 400 });
});
test('rejeita unidade inexistente ou inativa', async t => {
  simular(t, false);
  await assert.rejects(() => contextoAgendamento({ barbearia: String(unidade), barbeiro: String(profissional), usuario }), { status: 404 });
});
test('rejeita IDs malformados e unidade ausente para cliente antes de consultar banco', async () => {
  for (const valor of ['principal', '', null, { $ne: '' }]) await assert.rejects(() => unidadeAtiva(valor), { status: 400 });
  await assert.rejects(() => contextoAgendamento({ barbeiro: String(profissional), usuario }), { status: 400 });
});
test('rejeita profissional inativo, inexistente ou sem unidade', async t => {
  t.mock.method(Barbeiro, 'findOne', () => ({ select: async () => null }));
  await assert.rejects(() => contextoAgendamento({ barbearia: String(unidade), barbeiro: String(profissional), usuario }), { status: 400 });
});
test('gestão deriva unidade e verifica propriedade sem usar ID enviado como autorização', async t => {
  simular(t);
  t.mock.method(Barbearia, 'exists', async filtro => {
    assert.equal(filtro.adminEmail, 'gestor@example.test');
    return null;
  });
  await assert.rejects(() => contextoAgendamento({ barbeiro: String(profissional), usuario: { perfil: 'admin', email: 'gestor@example.test' } }), { status: 403 });
});
