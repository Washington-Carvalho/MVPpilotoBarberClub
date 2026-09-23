import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import { Barbearia } from '../models/Barbearia.js';
import { Barbeiro } from '../models/Barbeiro.js';
import { filtroUnidades, filtroEquipe, profissionalDaSessao } from './autorizacaoUnidade.js';

test('escopo administrativo é sempre vinculado ao e-mail da sessão', () => {
  assert.deepEqual(filtroUnidades({ perfil: 'admin', email: ' GESTOR@example.test ' }), { adminEmail: 'gestor@example.test' });
  assert.deepEqual(filtroUnidades({ perfil: 'recepcao', email: 'recepcao@example.test' }), { recepcaoEmails: 'recepcao@example.test' });
  for (const usuario of [undefined, { perfil: 'admin' }, { perfil: 'cliente', email: 'cliente@example.test' }, { perfil: 'barbeiro', email: 'barbeiro@example.test' }]) {
    assert.deepEqual(filtroUnidades(usuario), { _id: { $in: [] } });
  }
});

test('equipe sem unidade autorizada não recebe acesso global', async t => {
  t.mock.method(Barbearia, 'distinct', async () => []);
  assert.deepEqual(await filtroEquipe({ perfil: 'admin', email: 'gestor@example.test' }), { barbearia: { $in: [] } });
});

test('gestor reutiliza o cadastro profissional da sua identidade e unidade', async t => {
  const profissional = new Barbeiro({ nome: 'Gestor', email: 'gestor@example.test', barbearia: new mongoose.Types.ObjectId() });
  t.mock.method(Barbeiro, 'find', filtro => {
    assert.equal(filtro.email, profissional.email);
    return { limit: async () => [profissional] };
  });
  t.mock.method(Barbearia, 'exists', async filtro => {
    assert.equal(filtro.adminEmail, profissional.email);
    assert.equal(filtro.ativo, true);
    assert.equal(String(filtro._id), String(profissional.barbearia));
    return { _id: profissional.barbearia };
  });
  assert.equal(await profissionalDaSessao({ perfil: 'admin', email: profissional.email }), profissional);
});

test('identidades profissionais ambíguas não são escolhidas arbitrariamente', async t => {
  t.mock.method(Barbeiro, 'find', () => ({ limit: async () => [{}, {}] }));
  assert.equal(await profissionalDaSessao({ perfil: 'barbeiro', email: 'duplicado@example.test' }), null);
});

test('profissional sem unidade ou com unidade inativa é recusado', async t => {
  t.mock.method(Barbeiro, 'find', () => ({ limit: async () => [{ barbearia: null }] }));
  assert.equal(await profissionalDaSessao({ perfil: 'barbeiro', email: 'sem@example.test' }), null);
  t.mock.method(Barbeiro, 'find', () => ({ limit: async () => [{ barbearia: new mongoose.Types.ObjectId() }] }));
  t.mock.method(Barbearia, 'exists', async () => null);
  assert.equal(await profissionalDaSessao({ perfil: 'barbeiro', email: 'inativo@example.test' }), null);
});
