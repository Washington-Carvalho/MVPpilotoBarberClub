import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { once } from 'node:events';
import express from 'express';
import rotasFidelidade from '../routes/fidelidadeRoutes.js';
import { tratarErros } from '../middlewares/errorHandler.js';
import { excluir } from '../controllers/agendamentoController.js';
import { mongoIsolado } from '../../support/mongoIsolado.js';
import { ProgramaFidelidade } from '../models/ProgramaFidelidade.js';
import { MovimentoFidelidade } from '../models/MovimentoFidelidade.js';
import { Agendamento } from '../models/Agendamento.js';
import { Cliente } from '../models/Cliente.js';
import { Barbearia } from '../models/Barbearia.js';
import { Barbeiro } from '../models/Barbeiro.js';
import { Servico } from '../models/Servico.js';
import { TravaAgenda } from '../models/TravaAgenda.js';
import { ReservaAgenda } from '../models/ReservaAgenda.js';
import { configurarPrograma, processarCredito, recuperarCreditos, registrarMovimento, saldoFidelidade, unidadeFidelidade } from './fidelidade.js';
import { mudarStatus } from './operacoesAgenda.js';
import * as controller from '../controllers/fidelidadeController.js';
import { recuperarAgenda } from './recuperarAgenda.js';

test('fidelidade com MongoDB standalone temporário e índices reais', async t => {
  const banco = await mongoIsolado(t);
  await Promise.all([ProgramaFidelidade, MovimentoFidelidade, Agendamento, Cliente, Barbearia, Barbeiro, Servico, TravaAgenda, ReservaAgenda].map(m => m.init()));
  const gestor = { perfil: 'admin', email: 'gestor@example.test' };
  const profissional = { perfil: 'barbeiro', email: 'profissional@example.test' };
  const cliente = await Cliente.create({ nome: 'Cliente A', telefone: '000000000', email: 'cliente@example.test' });
  const outroCliente = await Cliente.create({ nome: 'Cliente B', telefone: '000000001', email: 'outro@example.test' });
  const usuarioCliente = { perfil: 'cliente', email: cliente.email };
  const unidade = await Barbearia.create({ nome: 'Unidade A', endereco: 'Rua A', bairro: 'Centro', cidade: 'Teste', adminEmail: gestor.email });
  const outra = await Barbearia.create({ nome: 'Unidade B', endereco: 'Rua B', bairro: 'Centro', cidade: 'Teste', adminEmail: 'outro@example.test' });
  const barbeiro = await Barbeiro.create({ nome: 'Profissional', email: profissional.email, barbearia: unidade._id });
  const servico = await Servico.create({ nome: 'Corte', preco: 30, duracao: 30 });
  const uid = String(unidade._id);
  const cfg = { versao: 0, ativo: true, nome: 'Clube Centro', pontosPorAtendimento: 1, pontosParaRecompensa: 10, beneficio: 'Um corte de cortesia' };
  let sequencia = 0;
  const criar = dados => Agendamento.create({ cliente: cliente._id, barbeiro: barbeiro._id, servico: servico._id, barbearia: unidade._id, dataHora: new Date(Date.UTC(2020, 0, 1, 8 + sequencia++)), status: 'concluido', concluidoEm: new Date(), fidelidade: { estado: 'pendente' }, ...dados });
  const chamar = async (fn, req) => { let resposta; await fn({ usuario: gestor, params: { unidade: uid }, query: {}, ...req }, { json: r => { resposta = r; } }, e => { throw e; }); return resposta; };
  const ajustar = pontos => registrarMovimento(gestor, uid, { cliente: String(cliente._id), pontos, descricao: 'Ajuste autorizado de teste', referencia: randomUUID() }, 'ajuste');
  const pedido = async () => ({ cliente: String(cliente._id), versaoSaldo: (await saldoFidelidade(cliente._id, uid)).versaoSaldo, programaVersao: 1 });
  await t.test('configuração cria versão imutável por unidade e recusa versão obsoleta', async () => {
    assert.equal((await configurarPrograma(gestor, uid, cfg)).versao, 1);
    await assert.rejects(() => configurarPrograma(gestor, uid, cfg), { status: 409 });
  });
  for (const status of ['agendado', 'confirmado', 'em_atendimento', 'cancelado']) await t.test(`${status} não gera crédito`, async () => {
    const item = await criar({ status }); assert.equal(await processarCredito(item._id), false);
    assert.equal(await MovimentoFidelidade.countDocuments({ agendamento: item._id }), 0);
  });
  await t.test('conclusão real grava pendência e crédito; repetição não duplica', async () => {
    const item = await criar({ status: 'em_atendimento', concluidoEm: null, fidelidade: null });
    await mudarStatus({ usuario: profissional, id: String(item._id), status: 'concluido', pessoal: true });
    assert.equal((await Agendamento.findById(item._id).select('+fidelidade')).fidelidade.estado, 'processado');
    await processarCredito(item._id);
    await assert.rejects(() => mudarStatus({ usuario: profissional, id: String(item._id), status: 'concluido', pessoal: true }), { status: 400 });
    assert.equal(await MovimentoFidelidade.countDocuments({ agendamento: item._id }), 1);
  });
  await t.test('processadores concorrentes geram exatamente um crédito', async () => {
    const item = await criar({});
    await Promise.all(Array.from({ length: 8 }, () => processarCredito(item._id)));
    assert.equal(await MovimentoFidelidade.countDocuments({ agendamento: item._id }), 1);
  });
  await t.test('índice de origem rejeita segunda referência para o mesmo atendimento', async () => {
    const original = await MovimentoFidelidade.findOne({ tipo: 'credito' }).select('+responsavel').lean();
    delete original._id; original.referencia = 'tentativa-duplicada';
    await assert.rejects(() => MovimentoFidelidade.create(original), { code: 11000 });
  });
  await t.test('falha de crédito não desfaz conclusão e recuperação é idempotente', async st => {
    const item = await criar({ status: 'em_atendimento', concluidoEm: null, fidelidade: null });
    const mock = st.mock.method(MovimentoFidelidade, 'updateOne', async () => { throw new Error('Falha simulada'); });
    await mudarStatus({ usuario: profissional, id: String(item._id), status: 'concluido', pessoal: true });
    const salvo = await Agendamento.findById(item._id).select('+fidelidade');
    assert.equal(salvo.status, 'concluido'); assert.equal(salvo.fidelidade.estado, 'pendente');
    mock.mock.restore(); await recuperarCreditos(uid); await recuperarCreditos(uid);
    assert.equal(await MovimentoFidelidade.countDocuments({ agendamento: item._id }), 1);
  });
  await t.test('resposta perdida após crédito mantém pendência recuperável sem duplicação', async st => {
    const item = await criar({}); const original = MovimentoFidelidade.updateOne.bind(MovimentoFidelidade);
    const mock = st.mock.method(MovimentoFidelidade, 'updateOne', async (...args) => { await original(...args); throw new Error('Resposta perdida'); });
    await assert.rejects(() => processarCredito(item._id)); mock.mock.restore();
    assert.equal((await Agendamento.findById(item._id).select('+fidelidade')).fidelidade.estado, 'pendente');
    await processarCredito(item._id); assert.equal(await MovimentoFidelidade.countDocuments({ agendamento: item._id }), 1);
  });
  await t.test('processo novo recupera pendência persistida, sem depender de memória da API', async () => {
    const item = await criar({});
    const script = `
      import mongoose from 'mongoose';
      import { processarCredito } from ${JSON.stringify(new URL('./fidelidade.js', import.meta.url).href)};
      await mongoose.connect(${JSON.stringify(banco.uri)});
      try { await processarCredito(${JSON.stringify(String(item._id))}); }
      finally { await mongoose.disconnect(); }
    `;
    await promisify(execFile)(process.execPath, ['--input-type=module', '-e', script], { cwd: new URL('../../', import.meta.url), windowsHide: true, timeout: 30000 });
    assert.equal((await Agendamento.findById(item._id).select('+fidelidade')).fidelidade.estado, 'processado');
    await processarCredito(item._id);
    assert.equal(await MovimentoFidelidade.countDocuments({ agendamento: item._id }), 1);
  });
  await t.test('legado sem unidade e conclusão antiga sem pendência não recebem crédito', async () => {
    for (const dados of [{ barbearia: null }, { fidelidade: null }]) {
      const item = await criar(dados); await processarCredito(item._id);
      assert.equal(await MovimentoFidelidade.countDocuments({ agendamento: item._id }), 0);
    }
  });
  await t.test('gestor e profissional não acessam outra unidade', async () => {
    await assert.rejects(() => configurarPrograma(gestor, String(outra._id), cfg), { status: 404 });
    await assert.rejects(() => unidadeFidelidade(profissional, String(outra._id)), { status: 403 });
    await assert.rejects(() => configurarPrograma(profissional, uid, cfg), { status: 403 });
  });
  await t.test('cliente não pode resgatar nem ajustar pontos', async () => {
    await assert.rejects(async () => registrarMovimento(usuarioCliente, uid, await pedido(), 'resgate'), { status: 403 });
    await assert.rejects(() => registrarMovimento(usuarioCliente, uid, { cliente: String(cliente._id), pontos: 1, descricao: 'Tentativa inválida', referencia: randomUUID() }, 'ajuste'), { status: 403 });
  });
  await t.test('saldo insuficiente não permite resgate', async () => {
    await assert.rejects(async () => registrarMovimento(gestor, uid, await pedido(), 'resgate'), { status: 422 });
  });
  await t.test('resgates concorrentes não negativam saldo e repetição é idempotente', async () => {
    const saldo = await saldoFidelidade(cliente._id, uid); await ajustar(10 - saldo.saldo);
    const body = await pedido();
    const resultados = await Promise.allSettled([registrarMovimento(gestor, uid, body, 'resgate'), registrarMovimento(profissional, uid, body, 'resgate')]);
    assert.ok(resultados.some(r => r.status === 'fulfilled'));
    await registrarMovimento(gestor, uid, body, 'resgate');
    assert.equal((await saldoFidelidade(cliente._id, uid)).saldo, 0);
    assert.equal(await MovimentoFidelidade.countDocuments({ tipo: 'resgate' }), 1);
  });
  await t.test('ajuste negativo sem saldo é rejeitado e referência repetida não duplica', async () => {
    await assert.rejects(() => ajustar(-1), { status: 422 });
    const body = { cliente: String(cliente._id), pontos: 2, descricao: 'Correção autorizada', referencia: randomUUID() };
    await registrarMovimento(gestor, uid, body, 'ajuste'); await registrarMovimento(gestor, uid, body, 'ajuste');
    assert.equal((await saldoFidelidade(cliente._id, uid)).saldo, 2);
  });
  await t.test('saldo de outra unidade não se mistura', async () => {
    assert.equal((await saldoFidelidade(cliente._id, outra._id)).saldo, 0);
  });
  await t.test('extrato é somente do cliente autenticado, paginado e sem dados privados', async () => {
    const r = await chamar(controller.minha, { usuario: usuarioCliente, query: { pagina: '1', limite: '2' } });
    assert.equal(r.extrato.itens.length, 2); assert.equal(r.extrato.temProxima, true);
    assert.equal(r.extrato.itens[0].responsavel, undefined);
    await assert.rejects(() => chamar(controller.minha, { usuario: usuarioCliente, query: { cliente: String(outroCliente._id) } }), { status: 400 });
    const vazio = await chamar(controller.minha, { usuario: { perfil: 'cliente', email: outroCliente.email } });
    assert.equal(vazio.saldo, 0); assert.deepEqual(vazio.extrato.itens, []);
    const fim = await chamar(controller.minha, { usuario: usuarioCliente, query: { pagina: '100' } });
    assert.equal(fim.extrato.temProxima, false);
  });
  await t.test('atendimento concluído não pode ser excluído junto com sua pendência', async () => {
    const item = await criar({});
    await assert.rejects(() => chamar(excluir, { params: { id: String(item._id) } }), { status: 409 });
    assert.ok(await Agendamento.exists({ _id: item._id }));
  });
  await t.test('paginação e projeção da gestão não expõem telefone, endereço ou responsável', async () => {
    const p = await chamar(controller.participantes, { query: { limite: '1' } });
    assert.equal(p.itens.length, 1); assert.equal(p.itens[0].nome, 'Cliente A');
    assert.deepEqual(Object.keys(p.itens[0]).sort(), ['_id', 'nome', 'saldo', 'versaoSaldo']);
    const m = await chamar(controller.movimentos, { query: { limite: '1' } });
    assert.equal(m.itens.length, 1); assert.equal(m.temProxima, true); assert.equal(m.itens[0].responsavel, undefined);
    await assert.rejects(() => chamar(controller.minha, { usuario: usuarioCliente, query: { limite: '51' } }), { status: 400 });
  });
  await t.test('rotas HTTP impedem acesso cruzado, crédito arbitrário e recuperação não autorizada', async st => {
    // O middleware de autenticação tem sua própria suíte; aqui a sessão isolada
    // permite verificar os guards reais de cada rota com os dados descartáveis.
    const app = express(); app.use(express.json());
    const usuarios = { admin: gestor, barbeiro: profissional, cliente: usuarioCliente, recepcao: { perfil: 'recepcao', email: 'recepcao@example.test' } };
    app.use((req, _res, next) => { req.usuario = usuarios[req.headers['x-perfil-teste']]; next(); });
    app.use('/fidelidade', rotasFidelidade); app.use(tratarErros);
    const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
    st.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
    const base = `http://127.0.0.1:${server.address().port}/fidelidade`;
    const request = (path, perfil, method = 'GET', body) => fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(perfil ? { 'x-perfil-teste': perfil } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    assert.equal((await request('/unidades')).status, 403);
    assert.equal((await request('/unidades', 'recepcao')).status, 403);
    for (const rota of ['programa', 'participantes', 'movimentos']) assert.equal((await request(`/${uid}/${rota}`, 'cliente')).status, 403);
    for (const rota of ['resgates', 'ajustes', 'recuperar']) assert.equal((await request(`/${uid}/${rota}`, 'cliente', 'POST', {})).status, 403);
    assert.equal((await request(`/${uid}/programa`, 'barbeiro', 'PUT', cfg)).status, 403);
    assert.equal((await request(`/${uid}/recuperar`, 'barbeiro', 'POST', {})).status, 403);
    assert.equal((await request(`/${uid}/minha`, 'admin')).status, 403);
    assert.equal((await request(`/${outra._id}/participantes`, 'admin')).status, 404);
    assert.equal((await request(`/${outra._id}/movimentos`, 'barbeiro')).status, 403);
    assert.equal((await request(`/${uid}/resgates`, 'admin', 'POST', { ...await pedido(), pontos: 100 })).status, 400);
    assert.equal((await request(`/${uid}/minha?cliente=${outroCliente._id}`, 'cliente')).status, 400);
    assert.equal((await request(`/${uid}/minha`, 'cliente')).status, 200);
  });
  await t.test('mudança de regra preserva crédito pendente pela versão na conclusão', async () => {
    const item = await criar({});
    await configurarPrograma(gestor, uid, { ...cfg, versao: 1, ativo: false, pontosPorAtendimento: 5 });
    await processarCredito(item._id);
    const credito = await MovimentoFidelidade.findOne({ agendamento: item._id });
    assert.equal(credito.pontos, 1); assert.equal(credito.programaVersao, 1);
    assert.equal(await ProgramaFidelidade.countDocuments({ barbearia: uid }), 2);
  });
  await t.test('programa inativo não gera crédito nem permite resgate', async () => {
    const item = await criar({ concluidoEm: new Date(Date.now() + 100) }); await processarCredito(item._id);
    assert.equal(await MovimentoFidelidade.countDocuments({ agendamento: item._id }), 0);
    await assert.rejects(async () => registrarMovimento(gestor, uid, { ...await pedido(), programaVersao: 2 }, 'resgate'), { status: 422 });
  });
  await t.test('falha de resposta de resgate retém trava; recuperação explícita preserva débito', async st => {
    await configurarPrograma(gestor, uid, { ...cfg, versao: 2 });
    // Aguarda somente a vigência futura de milissegundos causada pela fixture anterior.
    await new Promise(r => setTimeout(r, 150));
    await ajustar(10);
    const body = { ...await pedido(), programaVersao: 3 };
    const original = MovimentoFidelidade.create.bind(MovimentoFidelidade);
    const mock = st.mock.method(MovimentoFidelidade, 'create', async dados => { await original(dados); throw new Error('Resposta perdida'); });
    await assert.rejects(() => registrarMovimento(gestor, uid, body, 'resgate')); mock.mock.restore();
    const trava = await TravaAgenda.findById('agenda'); assert.ok(trava);
    await recuperarAgenda({ operacao: trava.operacao, confirmarEscritoresParados: true });
    const saldo = (await saldoFidelidade(cliente._id, uid)).saldo;
    await registrarMovimento(gestor, uid, body, 'resgate');
    assert.equal((await saldoFidelidade(cliente._id, uid)).saldo, saldo);
  });
});


