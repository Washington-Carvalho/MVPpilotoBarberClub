import assert from 'node:assert/strict';
import test from 'node:test';
import { autenticar, login, permitir } from './autenticacao.js';

function resposta() {
  return {
    codigo: 200,
    corpo: null,
    status(codigo) { this.codigo = codigo; return this; },
    json(corpo) { this.corpo = corpo; return this; }
  };
}

test('login administrativo gera uma sessão autenticável', async () => {
  const res = resposta();
  await login({ body: { email: 'admin@barberclub.com', senha: 'admin123' } }, res, assert.fail);
  const req = { headers: { authorization: `Bearer ${res.corpo.token}` } };
  let passou = false;
  autenticar(req, resposta(), () => { passou = true; });
  assert.equal(passou, true);
  assert.equal(req.usuario.perfil, 'admin');
});

test('perfil cliente é bloqueado em middleware administrativo', () => {
  const res = resposta();
  let passou = false;
  permitir('admin', 'recepcao')({ usuario: { perfil: 'cliente' } }, res, () => { passou = true; });
  assert.equal(passou, false);
  assert.equal(res.codigo, 403);
});

test('perfil barbeiro só passa em rotas autorizadas para barbeiro', () => {
  let passou = false;
  permitir('barbeiro')({ usuario: { perfil: 'barbeiro' } }, resposta(), () => { passou = true; });
  assert.equal(passou, true);
});
