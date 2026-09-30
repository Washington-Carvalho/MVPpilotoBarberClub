import assert from 'node:assert/strict';
import test from 'node:test';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import mongoose from 'mongoose';
import { Cliente } from '../models/Cliente.js';
import { Barbearia } from '../models/Barbearia.js';
import { Barbeiro } from '../models/Barbeiro.js';
import { Agendamento } from '../models/Agendamento.js';
import { Servico } from '../models/Servico.js';
import { TravaAgenda } from '../models/TravaAgenda.js';

// Credenciais efêmeras de teste: não lê .env e não conecta ao MongoDB.
const senha = randomBytes(24).toString('hex');
process.env.AUTH_SECRET = randomBytes(32).toString('hex');
for (const perfil of ['ADMIN', 'BARBEIRO', 'CLIENTE']) {
  process.env[`${perfil}_EMAIL`] = `${perfil.toLowerCase()}@example.test`;
  process.env[`${perfil}_PASSWORD`] = senha;
}
const { default: app } = await import('../app.js');

function consulta(valor) {
  const query = { then: (resolve, reject) => Promise.resolve(valor).then(resolve, reject) };
  for (const metodo of ['select', 'populate', 'sort', 'skip', 'limit']) query[metodo] = () => query;
  return query;
}

test('regressão HTTP autenticada com persistência isolada', async t => {
  t.mock.method(TravaAgenda, 'create', async () => ({}));
  t.mock.method(TravaAgenda, 'deleteOne', async () => ({}));
  const unidade = new Barbearia({ _id: new mongoose.Types.ObjectId(), nome: 'Unidade de teste', endereco: 'Rua de teste', adminEmail: process.env.ADMIN_EMAIL });
  const profissional = { _id: new mongoose.Types.ObjectId(), nome: 'Profissional', email: process.env.BARBEIRO_EMAIL, barbearia: unidade._id, ativo: true };
  const cliente = new Cliente({ _id: new mongoose.Types.ObjectId(), nome: 'Cliente', telefone: '11999999999', email: process.env.CLIENTE_EMAIL, ativo: true });
  t.mock.method(Cliente, 'findOneAndUpdate', () => consulta(cliente));
  t.mock.method(Cliente, 'findOne', filtro => {
    assert.equal(filtro.email, process.env.CLIENTE_EMAIL);
    return consulta(cliente);
  });
  t.mock.method(Barbearia, 'find', () => consulta([unidade]));
  t.mock.method(Barbearia, 'findOne', () => consulta(unidade));
  t.mock.method(Barbearia, 'exists', async () => ({ _id: unidade._id }));
  t.mock.method(Barbearia, 'distinct', async () => [unidade._id]);
  t.mock.method(Barbeiro, 'find', () => consulta([profissional]));
  t.mock.method(Barbeiro, 'findOne', () => consulta(profissional));
  t.mock.method(Barbeiro, 'aggregate', async () => []);
  t.mock.method(Agendamento, 'find', () => consulta([]));
  const gravar = t.mock.method(Agendamento, 'create', () => { throw new Error('Escrita inesperada'); });
  t.mock.method(Servico, 'find', () => consulta([]));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const tokens = {};
  async function chamar(path, perfil, dados) {
    return fetch(base + path, { method: dados ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(perfil ? { Authorization: `Bearer ${tokens[perfil]}` } : {}) }, ...(dados ? { body: JSON.stringify(dados) } : {}) });
  }
  for (const perfil of ['admin', 'barbeiro', 'cliente']) {
    await t.test(`login ${perfil} mantém sessão utilizável`, async () => {
      const res = await chamar('/auth/login', null, { email: process.env[`${perfil.toUpperCase()}_EMAIL`], senha });
      assert.equal(res.status, 200);
      const sessao = await res.json();
      assert.equal(sessao.usuario.perfil, perfil);
      tokens[perfil] = sessao.token;
    });
  }
  await t.test('cliente acessa Home, Perfil, Agenda e Agendar com a própria identidade', async () => {
    for (const visao of ['inicio', 'perfil', 'agenda', 'agendar']) {
      const res = await chamar(`/portal/cliente?visao=${visao}`, 'cliente');
      assert.equal(res.status, 200);
      assert.equal((await res.json()).cliente._id, String(cliente._id));
    }
    const res = await chamar('/portal/catalogo', 'cliente');
    assert.equal(res.status, 200);
    assert.equal(Object.hasOwn((await res.json()).barbearias[0], 'adminEmail'), false);
  });
  await t.test('gestão mantém acesso a Minha Barbearia e equipe; barbeiro ao painel', async () => {
    for (const path of ['/barbearias', '/barbeiros']) assert.equal((await chamar(path, 'admin')).status, 200);
    assert.equal((await chamar('/portal/barbeiro', 'barbeiro')).status, 200);
  });
  await t.test('agenda pessoal exige papel profissional e recusa IDs arbitrários', async () => {
    assert.equal((await chamar('/portal/barbeiro')).status, 401);
    assert.equal((await chamar('/portal/barbeiro', 'cliente')).status, 403);
    assert.equal((await chamar('/portal/profissional/vinculo', 'cliente')).status, 403);
    assert.equal((await chamar('/portal/barbeiro?barbeiro=outro', 'barbeiro')).status, 400);
    assert.equal((await chamar('/portal/barbeiro?data=2026-09-30', 'barbeiro')).status, 200);
    const semVinculo = t.mock.method(Barbeiro, 'find', () => consulta([]));
    assert.equal((await chamar('/portal/barbeiro', 'admin')).status, 403);
    assert.equal((await chamar('/portal/barbeiro', 'barbeiro')).status, 403);
    semVinculo.mock.restore();
  });
  await t.test('rota de profissionais exige sessão cliente e valida IDs', async () => {
    const path = `/portal/catalogo/${unidade._id}/barbeiros`;
    assert.equal((await chamar(path)).status, 401);
    assert.equal((await chamar(path, 'barbeiro')).status, 403);
    assert.equal((await chamar(path, 'cliente')).status, 200);
    assert.equal((await chamar('/portal/catalogo/principal/barbeiros', 'cliente')).status, 400);
    assert.equal((await chamar('/barbearias', 'cliente')).status, 403);
  });
  await t.test('histórico e detalhe exigem sessão cliente; ID alheio não expõe atendimento', async () => {
    const path = '/portal/cliente/historico';
    assert.equal((await chamar(path)).status, 401);
    assert.equal((await chamar(path, 'barbeiro')).status, 403);
    assert.equal((await chamar(path, 'admin')).status, 403);
    const res = await chamar(`${path}?cliente=outro&pagina=1&limite=2`, 'cliente');
    assert.equal(res.status, 200); assert.equal((await res.json()).temProxima, false);
    const id = new mongoose.Types.ObjectId();
    t.mock.method(Agendamento, 'findById', async () => ({ _id: id, cliente: new mongoose.Types.ObjectId() }));
    assert.equal((await chamar(`/portal/cliente/agendamentos/${id}`)).status, 401);
    assert.equal((await chamar(`/portal/cliente/agendamentos/${id}`, 'cliente')).status, 404);
    const remarcacao = await fetch(`${base}/portal/cliente/agendamentos/${id}/remarcar`, { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens.cliente}` }, body: JSON.stringify({ barbearia: String(unidade._id), barbeiro: String(profissional._id), servico: String(new mongoose.Types.ObjectId()), dataHora: '2099-05-11T13:00:00Z', versao: new Date().toISOString() }) });
    assert.equal(remarcacao.status, 404); assert.equal(gravar.mock.callCount(), 0);
  });
  await t.test('requisição direta com unidade alheia é recusada antes de gravar', async () => {
    const res = await chamar('/portal/cliente/agendamentos', 'cliente', { barbearia: String(new mongoose.Types.ObjectId()), barbeiro: String(profissional._id), servico: String(new mongoose.Types.ObjectId()), dataHora: '2099-05-11T13:00:00.000Z' });
    assert.equal(res.status, 400);
    assert.deepEqual(Object.keys(await res.json()), ['mensagem']);
    assert.equal(gravar.mock.callCount(), 0);
  });
});
