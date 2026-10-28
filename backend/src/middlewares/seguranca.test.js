import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { autenticar, login, validarConfiguracaoAutenticacao } from './autenticacao.js';
import { hashSenha, verificarSenha, contasConfiguradas } from '../services/credenciais.js';
import { tratarErros } from './errorHandler.js';

const resposta = () => ({ codigo: 200, corpo: null, status(n) { this.codigo = n; return this; }, json(v) { this.corpo = v; return this; }, set() {} });
const segredo = crypto.randomBytes(32).toString('hex');
process.env.AUTH_SECRET = segredo;
const senha = crypto.randomBytes(24).toString('hex');
process.env.ADMIN_EMAIL = 'seguranca@example.test';
process.env.ADMIN_PASSWORD_HASH = hashSenha(senha);
validarConfiguracaoAutenticacao();

test('hash possui salt e verifica senha sem guardar texto puro', () => {
  const hash = hashSenha(senha);
  assert.notEqual(hash, hashSenha(senha));
  assert.equal(verificarSenha(senha, hash), true);
  assert.equal(verificarSenha('incorreta', hash), false);
  assert.equal(verificarSenha(senha, 'invalido'), false);
});

test('login com hash mantém perfil e não expõe credencial', async () => {
  const res = resposta();
  await login({ ip: 'hash', body: { email: process.env.ADMIN_EMAIL, senha } }, res, assert.fail);
  assert.equal(res.codigo, 200);
  assert.equal(res.corpo.usuario.perfil, 'admin');
  assert.equal(JSON.stringify(res.corpo).includes(senha), false);
  assert.equal(JSON.stringify(res.corpo).includes(process.env.ADMIN_PASSWORD_HASH), false);
});

for (const body of [{ email: {}, senha }, { email: process.env.ADMIN_EMAIL, senha: [] }, { email: process.env.ADMIN_EMAIL, senha, perfil: 'admin' }, { email: 'a', senha: 'a'.repeat(257) }]) {
  test('login rejeita tipos/campos não permitidos', async () => {
    const res = resposta(); await login({ ip: crypto.randomUUID(), body }, res, assert.fail); assert.equal(res.codigo, 400);
  });
}

test('login limita tentativas por origem sem confiar em cabeçalho encaminhado', async () => {
  for (let i = 0; i < 20; i++) {
    const res = resposta(); await login({ ip: 'limite', body: { email: 'ausente@example.test', senha } }, res, assert.fail); assert.equal(res.codigo, 401);
  }
  const res = resposta(); await login({ ip: 'limite', body: { email: process.env.ADMIN_EMAIL, senha } }, res, assert.fail); assert.equal(res.codigo, 429);
});

for (const exp of [undefined, null, '9999999999999', Date.now() - 100, Date.now() + 999999999]) {
  test(`sessão rejeita expiração inválida (${typeof exp})`, () => {
    const p = Buffer.from(JSON.stringify({ email: 'a@example.test', perfil: 'admin', exp })).toString('base64url');
    const token = `${p}.${crypto.createHmac('sha256', segredo).update(p).digest('base64url')}`;
    const res = resposta(); autenticar({ headers: { authorization: `Bearer ${token}` } }, res, assert.fail); assert.equal(res.codigo, 401);
  });
}
test('sessão rejeita partes extras e assinatura adulterada', async () => {
  const res = resposta(); await login({ ip: 'token', body: { email: process.env.ADMIN_EMAIL, senha } }, res, assert.fail);
  for (const token of [res.corpo.token + '.extra', res.corpo.token + 'x']) {
    const r = resposta(); autenticar({ headers: { authorization: `Bearer ${token}` } }, r, assert.fail); assert.equal(r.codigo, 401);
  }
});

test('produção rejeita senha em texto puro e configuração sem segredo', () => {
  const anterior = process.env.NODE_ENV;
  const hash = process.env.ADMIN_PASSWORD_HASH;
  try {
    process.env.NODE_ENV = 'production'; delete process.env.ADMIN_PASSWORD_HASH; process.env.ADMIN_PASSWORD = senha;
    assert.throws(contasConfiguradas, /PASSWORD_HASH/);
    delete process.env.AUTH_SECRET; assert.throws(validarConfiguracaoAutenticacao, /AUTH_SECRET/);
  } finally {
    process.env.AUTH_SECRET = segredo; process.env.ADMIN_PASSWORD_HASH = hash; delete process.env.ADMIN_PASSWORD;
    if (anterior === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = anterior;
    validarConfiguracaoAutenticacao();
  }
});

test('inicialização sem contas é recusada, sem conta padrão implícita', () => {
  const chaves = Object.keys(process.env).filter(k => /^(ADMIN|RECEPCAO|BARBEIRO|CLIENTE)_(EMAIL|PASSWORD|PASSWORD_HASH)$/.test(k));
  const anteriores = Object.fromEntries(chaves.map(k => [k, process.env[k]]));
  try {
    for (const chave of chaves) delete process.env[chave];
    assert.deepEqual(contasConfiguradas(), []);
    assert.throws(validarConfiguracaoAutenticacao, /ao menos uma conta/);
  } finally { Object.assign(process.env, anteriores); validarConfiguracaoAutenticacao(); }
});

test('produção aceita hash explícito e não cria segunda identidade para gestor', () => {
  const anterior = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = 'production';
    assert.equal(contasConfiguradas().filter(c => c.email === process.env.ADMIN_EMAIL).length, 1);
    process.env.BARBEIRO_EMAIL = process.env.ADMIN_EMAIL;
    process.env.BARBEIRO_PASSWORD_HASH = process.env.ADMIN_PASSWORD_HASH;
    assert.throws(contasConfiguradas, /perfis conflitantes/);
  } finally {
    delete process.env.BARBEIRO_EMAIL; delete process.env.BARBEIRO_PASSWORD_HASH;
    if (anterior === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = anterior;
  }
});

for (const [erro, codigo] of [[{ name: 'CastError' }, 400], [{ type: 'entity.too.large' }, 413], [{ type: 'encoding.unsupported' }, 415], [{ codigoPublico: 'cors' }, 403]]) {
  test(`erro previsível retorna ${codigo} sem detalhes internos`, () => {
    const res = resposta(); tratarErros({ ...erro, message: 'detalhe-interno' }, {}, res, assert.fail);
    assert.equal(res.codigo, codigo); assert.equal(JSON.stringify(res.corpo).includes('detalhe-interno'), false);
  });
}
