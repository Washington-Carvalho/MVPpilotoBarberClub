import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { once } from 'node:events';
import { mongoIsolado } from '../../support/mongoIsolado.js';
import { Barbearia } from '../models/Barbearia.js';
import { Barbeiro } from '../models/Barbeiro.js';
import { Cliente } from '../models/Cliente.js';
import { Agendamento } from '../models/Agendamento.js';
import { Servico } from '../models/Servico.js';

test('isolamento administrativo e validação HTTP em banco descartável', async t => {
  await mongoIsolado(t);
  process.env.AUTH_SECRET = crypto.randomBytes(32).toString('hex');
  process.env.CATALOGO_ADMIN_EMAIL = 'catalogo@example.test';
  const { default: app } = await import('../app.js');
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  function token(email, perfil = 'admin') {
    const p = Buffer.from(JSON.stringify({ email, perfil, exp: Date.now() + 60000 })).toString('base64url');
    return `${p}.${crypto.createHmac('sha256', process.env.AUTH_SECRET).update(p).digest('base64url')}`;
  }
  async function api(path, method = 'GET', body, email = 'gestor@example.test', headers = {}) {
    return fetch(base + path, { method, headers: { Authorization: `Bearer ${token(email)}`, 'Content-Type': 'application/json', ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
  }
  const propria = await Barbearia.create({ nome: 'Unidade fictícia A', endereco: 'Rua teste', bairro: 'Centro', cidade: 'Cidade fictícia', adminEmail: 'gestor@example.test' });
  const alheia = await Barbearia.create({ nome: 'Unidade fictícia B', endereco: 'Rua teste', bairro: 'Centro', cidade: 'Cidade fictícia', adminEmail: 'outro@example.test' });
  const p = await Barbeiro.create({ nome: 'Profissional A', barbearia: propria._id });
  const q = await Barbeiro.create({ nome: 'Profissional B', barbearia: alheia._id });
  const c = await Cliente.create({ nome: 'Cliente A', telefone: '000000000', email: 'a@example.test', observacoes: 'privada' });
  const d = await Cliente.create({ nome: 'Cliente B', telefone: '000000000', email: 'b@example.test' });
  const s = await Servico.create({ nome: 'Serviço teste', preco: 30, duracao: 30 });
  const a = await Agendamento.create({ cliente: c._id, barbeiro: p._id, servico: s._id, barbearia: propria._id, dataHora: new Date(), status: 'cancelado' });
  const b = await Agendamento.create({ cliente: d._id, barbeiro: q._id, servico: s._id, barbearia: alheia._id, dataHora: new Date(), status: 'cancelado' });
  const legado = await Agendamento.create({ cliente: c._id, barbeiro: p._id, servico: s._id, dataHora: new Date(), status: 'cancelado' });
  await t.test('agenda limita unidades e mantém legado sem inventar unidade', async () => {
    const res = await api('/agendamentos'); assert.equal(res.status, 200);
    const itens = await res.json(); assert.equal(itens.length, 2); assert.ok(itens.some(x => x._id === String(a._id))); assert.ok(itens.some(x => x._id === String(legado._id) && !x.barbearia));
    assert.equal((await api(`/agendamentos/${b._id}`)).status, 404);
  });
  await t.test('cliente alheio não é lido nem alterado', async () => {
    const itens = await (await api('/clientes')).json(); assert.equal(itens.length, 1); assert.equal(itens[0]._id, String(c._id)); assert.equal(itens[0].observacoes, ''); assert.equal(itens[0].podeEditar, false);
    assert.equal((await api(`/clientes/${d._id}`)).status, 404);
    assert.equal((await api(`/clientes/${d._id}`, 'PUT', { nome: 'Invasão' })).status, 404);
    assert.equal((await Cliente.findById(d._id)).nome, 'Cliente B');
    assert.equal((await api('/agendamentos', 'POST', { cliente: String(d._id), barbeiro: String(p._id), servico: String(s._id), dataHora: '2099-05-11T13:00:00Z' })).status, 404);
  });
  await t.test('cadastro novo possui dono explícito sem expor metadado e protege identidade', async () => {
    const res = await api('/clientes', 'POST', { nome: 'Novo fictício', telefone: '00000000', email: 'novo@example.test' }); assert.equal(res.status, 201);
    const item = await res.json(); assert.equal(item.podeEditar, true); assert.equal(item.cadastradoPor, undefined);
    assert.equal((await api(`/clientes/${item._id}`, 'PUT', { nome: 'Editado' })).status, 200);
    assert.equal((await api(`/clientes/${item._id}`, 'PUT', { email: 'a@example.test' })).status, 403);
    assert.equal((await api(`/clientes/${item._id}`, 'PUT', { nome: 'Outro' }, 'outro@example.test')).status, 404);
  });
  await t.test('catálogo compartilhado exige responsável explícito e preserva histórico', async () => {
    assert.equal((await api(`/servicos/${s._id}`, 'PUT', { preco: 40 })).status, 403);
    assert.equal((await api(`/servicos/${s._id}`, 'PUT', { preco: 40 }, 'catalogo@example.test')).status, 200);
    assert.equal((await api(`/servicos/${s._id}`, 'DELETE', undefined, 'catalogo@example.test')).status, 409);
  });
  await t.test('CORS, tamanho, identificador e cabeçalhos seguros', async () => {
    assert.equal((await api('/clientes', 'GET', undefined, undefined, { Origin: 'https://nao-autorizado.invalid' })).status, 403);
    assert.equal((await api('/clientes/invalido')).status, 400);
    assert.equal((await api('/clientes', 'POST', { nome: 'a'.repeat(22000) })).status, 413);
    const res = await api('/clientes'); assert.equal(res.headers.get('x-content-type-options'), 'nosniff'); assert.equal(res.headers.get('x-powered-by'), null); assert.equal(res.headers.get('cache-control'), 'no-store');
  });
});
