import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import { Agendamento } from './Agendamento.js';

const dados = () => ({ cliente: new mongoose.Types.ObjectId(), barbeiro: new mongoose.Types.ObjectId(), servico: new mongoose.Types.ObjectId(), dataHora: new Date() });

test('agendamento legado sem unidade permanece válido e legível', async () => {
  const item = new Agendamento(dados());
  await assert.doesNotReject(() => item.validate());
  assert.equal(item.barbearia, null);
  assert.equal(Agendamento.hydrate(dados()).barbearia, null);
});

test('agendamento aceita referência real de unidade sem alterar vínculos existentes', async () => {
  const barbearia = new mongoose.Types.ObjectId();
  const item = new Agendamento({ ...dados(), barbearia });
  await item.validate();
  assert.equal(String(item.toObject().barbearia), String(barbearia));
  assert.equal(item.status, 'agendado');
});
