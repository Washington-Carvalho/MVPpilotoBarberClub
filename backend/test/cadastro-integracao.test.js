import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, createHmac } from 'node:crypto';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mongoIsolado } from '../support/mongoIsolado.js';
import { configurarAcessoDemo } from '../support/dadosDemonstracao.js';
import { Cliente } from '../src/models/Cliente.js';
import { Barbeiro } from '../src/models/Barbeiro.js';
import { Barbearia } from '../src/models/Barbearia.js';

test('integração do cadastro preserva segurança e inicialização real', async t => {
  const senha = randomBytes(20).toString('hex');
  configurarAcessoDemo(senha);
  const { uri } = await mongoIsolado(t);
  const unidade = await Barbearia.create({ nome: 'Unidade fictícia', endereco: 'Rua teste', bairro: 'Centro', cidade: 'Cidade fictícia', adminEmail: 'admin@demo.example.test' });
  const { default: app } = await import('../src/app.js');
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const base = 'http://127.0.0.1:' + server.address().port + '/api/auth';
  async function post(path, body) {
    const res = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: res.status, body: await res.json(), cache: res.headers.get('cache-control') };
  }
  const dados = { nome: 'Cliente fictício', email: 'novo@example.test', telefone: '(11) 91234-5678', senha };
  await t.test('cadastro emite sessão cliente e persiste hash oculto', async () => {
    const r = await post('/registrar', dados);
    assert.equal(r.status, 201); assert.equal(r.body.usuario.perfil, 'cliente'); assert.equal(r.cache, 'no-store');
    const normal = await Cliente.findOne({ email: dados.email }); assert.equal(normal.senha, undefined);
    const completo = await Cliente.findById(normal._id).select('+senha'); assert.match(completo.senha, /^scrypt:/);
  });
  await t.test('login cadastrado funciona por e-mail e telefone', async () => {
    for (const email of [dados.email, '+55 (11) 91234-5678']) {
      const r = await post('/login', { email, senha }); assert.equal(r.status, 200); assert.equal(r.body.usuario.email, dados.email);
    }
  });
  await t.test('cadastro não aceita papel administrativo nem dono arbitrário', async () => {
    for (const extra of [{ perfil: 'admin' }, { cadastradoPor: 'intruso@example.test' }])
      assert.equal((await post('/registrar', { ...dados, ...extra })).status, 400);
    assert.equal((await post('/registrar', { ...dados, email: 'admin@demo.example.test' })).status, 409);
  });
  await t.test('duplicidade concorrente confirma no máximo um cadastro', async () => {
    const entradas = await Promise.all([1, 2].map(() => post('/registrar', { ...dados, email: 'simultaneo@example.test', telefone: '11912345679' })));
    assert.equal(entradas.filter(r => r.status === 201).length, 1);
    assert.equal(entradas.filter(r => r.status === 409).length, 1);
    assert.equal(await Cliente.countDocuments({ email: 'simultaneo@example.test' }), 1);
  });
  await t.test('profissional público aguarda ativação e não recebe token', async () => {
    const r = await post('/registrar', { ...dados, email: 'profissional@example.test', telefone: '11912345680', perfil: 'barbeiro', barbearia: String(unidade._id) });
    assert.equal(r.status, 201); assert.equal(r.body.pendente, true); assert.equal(r.body.token, undefined);
    const profissional = await Barbeiro.findOne({ email: 'profissional@example.test' }).select('+senha');
    assert.equal(profissional.ativo, false); assert.match(profissional.senha, /^scrypt:/);
    assert.equal((await post('/login', { email: profissional.email, senha })).status, 401);
    await Barbeiro.updateOne({ _id: profissional._id }, { $set: { ativo: true } });
    assert.equal((await post('/login', { email: profissional.email, senha })).body.usuario.perfil, 'barbeiro');
  });
  await t.test('hash legado permanece utilizável e é atualizado após login válido', async () => {
    await Cliente.create({ nome: 'Legado', email: 'legado@example.test', telefone: '11912345681', senha: createHmac('sha256', process.env.AUTH_SECRET).update(senha).digest('hex') });
    assert.equal((await post('/login', { email: 'legado@example.test', senha })).status, 200);
    assert.match((await Cliente.findOne({ email: 'legado@example.test' }).select('+senha')).senha, /^scrypt:/);
    assert.equal((await post('/login', { email: 'legado@example.test', senha: 'incorreta' })).status, 401);
  });
  await t.test('server.js inicia com configuração explícita e MongoDB descartável', async () => {
    const socket = createServer().listen(0, '127.0.0.1'); await once(socket, 'listening');
    const porta = socket.address().port; await new Promise(resolve => socket.close(resolve));
    const child = spawn(process.execPath, ['server.js'], { env: { ...process.env, MONGODB_URI: uri, PORT: String(porta) }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    t.after(async () => { if (child.exitCode === null) { const terminou = once(child, 'exit'); child.kill(); await terminou; } });
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('API não inicializou dentro do prazo')), 20000);
      child.stdout.on('data', chunk => { if (chunk.toString().includes('API disponível')) { clearTimeout(timeout); resolve(); } });
      child.once('exit', () => { clearTimeout(timeout); reject(new Error('API encerrou antes de iniciar')); });
      child.once('error', reject);
    });
    const res = await fetch('http://127.0.0.1:' + porta + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@demo.example.test', senha }) });
    assert.equal(res.status, 200);
  });
});
