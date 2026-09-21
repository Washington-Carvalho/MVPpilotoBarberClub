import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import { Barbeiro } from './Barbeiro.js';

test('barbeiro exige vínculo com exatamente uma barbearia', async () => {
  const semUnidade = new Barbeiro({ nome: 'Profissional sem unidade' });
  await assert.rejects(() => semUnidade.validate(), /barbearia/i);

  const comUnidade = new Barbeiro({
    nome: 'Profissional vinculado',
    barbearia: new mongoose.Types.ObjectId()
  });
  await assert.doesNotReject(() => comUnidade.validate());
});
