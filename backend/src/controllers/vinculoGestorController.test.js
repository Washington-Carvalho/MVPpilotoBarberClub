import assert from 'node:assert/strict';
import test from 'node:test';
import { Barbeiro } from '../models/Barbeiro.js';
import { Barbearia } from '../models/Barbearia.js';
import { TravaAgenda } from '../models/TravaAgenda.js';
import { vincularGestor } from './vinculoGestorController.js';

const id = '000000000000000000000001';
const usuario = { perfil: 'admin', email: 'gestor@example.test' };
function preparar(t, { email = '', ativo = true, autorizado = true, duplicado = false } = {}) {
  t.mock.method(TravaAgenda, 'create', async () => ({}));
  t.mock.method(TravaAgenda, 'deleteOne', async () => ({}));
  t.mock.method(Barbeiro, 'findById', async () => ({ _id: id, barbearia: 'unidade', ativo, email }));
  t.mock.method(Barbearia, 'exists', async filtro => { assert.equal(filtro.adminEmail, usuario.email); assert.equal(filtro._id, 'unidade'); return autorizado ? {} : null; });
  t.mock.method(Barbeiro, 'exists', async filtro => { assert.equal(filtro.email, usuario.email); assert.equal(filtro._id.$ne, id); return duplicado ? {} : null; });
  return t.mock.method(Barbeiro, 'findOneAndUpdate', async (filtro, update) => {
    assert.equal(filtro.barbearia, 'unidade'); assert.equal(filtro.ativo, true);
    assert.deepEqual(update, { $set: { email: usuario.email } }); return { _id: id };
  });
}
test('vínculo explícito associa a identidade ao profissional existente, sem criar conta', async t => {
  const gravar = preparar(t); let resposta;
  await vincularGestor({ usuario, params: { id }, body: {} }, { json: r => { resposta = r; } }, assert.fail);
  assert.equal(gravar.mock.callCount(), 1); assert.match(resposta.mensagem, /vinculada/);
});
for (const [nome, config, status] of [
  ['unidade alheia', { autorizado: false }, 404], ['profissional inativo', { ativo: false }, 422],
  ['identidade alheia', { email: 'outro@example.test' }, 409], ['identidade duplicada', { duplicado: true }, 409]
]) test(`vínculo rejeita ${nome} antes de escrever`, async t => {
  const gravar = preparar(t, config); let erro;
  await vincularGestor({ usuario, params: { id }, body: {} }, {}, e => { erro = e; });
  assert.equal(erro.status, status); assert.equal(gravar.mock.callCount(), 0);
});
test('somente gestor e sua própria identidade podem ser vinculados', async () => {
  for (const [u, body, status] of [[{ ...usuario, perfil: 'barbeiro' }, {}, 403], [usuario, { email: 'alheio@example.test' }, 400]]) {
    let erro; await vincularGestor({ usuario: u, params: { id }, body }, {}, e => { erro = e; }); assert.equal(erro.status, status);
  }
});
