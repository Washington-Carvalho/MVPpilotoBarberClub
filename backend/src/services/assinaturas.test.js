import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { once } from 'node:events';
import express from 'express';
import assinaturaRoutes from '../routes/assinaturaRoutes.js';
import { tratarErros } from '../middlewares/errorHandler.js';
import { mongoIsolado } from '../../support/mongoIsolado.js';
import { Plano } from '../models/Plano.js';
import { Assinatura } from '../models/Assinatura.js';
import { PeriodoAssinatura } from '../models/PeriodoAssinatura.js';
import { EventoAssinatura } from '../models/EventoAssinatura.js';
import { ConsumoAssinatura } from '../models/ConsumoAssinatura.js';
import { ServicoUnidade } from '../models/ServicoUnidade.js';
import { Cliente } from '../models/Cliente.js';
import { Barbearia } from '../models/Barbearia.js';
import { Barbeiro } from '../models/Barbeiro.js';
import { Servico } from '../models/Servico.js';
import { Agendamento } from '../models/Agendamento.js';
import { ProgramaFidelidade } from '../models/ProgramaFidelidade.js';
import { MovimentoFidelidade } from '../models/MovimentoFidelidade.js';
import { TravaAgenda } from '../models/TravaAgenda.js';
import { ReservaAgenda } from '../models/ReservaAgenda.js';
import { salvarPlano, solicitarAssinatura, vincularServico } from './planos.js';
import { alterarAssinatura, assinaturaAutorizada, confirmarPagamentoManual, reconciliarEventos, solicitarCancelamento, statusEfetivo } from './assinaturas.js';
import { coberturaDisponivel, processarConsumo } from './beneficiosAssinatura.js';
import { mudarStatus } from './operacoesAgenda.js';
import { processarCredito } from './fidelidade.js';
import { partesLocais } from './tempoAgenda.js';
import { comTravaAgenda } from './travaAgenda.js';

test('assinaturas com MongoDB standalone isolado', async t => {
  const banco = await mongoIsolado(t);
  const models = [Plano, Assinatura, PeriodoAssinatura, EventoAssinatura, ConsumoAssinatura, ServicoUnidade, Cliente, Barbearia, Barbeiro, Servico, Agendamento, ProgramaFidelidade, MovimentoFidelidade, TravaAgenda, ReservaAgenda];
  await Promise.all(models.map(m => m.init()));
  const gestor = { perfil: 'admin', email: 'gestor@example.test' }, usuario = { perfil: 'cliente', email: 'cliente@example.test' };
  let unidade, outra, cliente, barbeiro, servico, plano, body;
  t.beforeEach(async () => {
    await Promise.all(models.map(m => m.deleteMany({})));
    unidade = await Barbearia.create({ nome: 'Unidade Teste', endereco: 'Rua', bairro: 'Centro', cidade: 'Teste', adminEmail: gestor.email });
    outra = await Barbearia.create({ nome: 'Outra Unidade', endereco: 'Rua', bairro: 'Centro', cidade: 'Teste', adminEmail: 'outro@example.test' });
    cliente = await Cliente.create({ nome: 'Cliente', telefone: '000000000', email: usuario.email });
    barbeiro = await Barbeiro.create({ nome: 'Equipe', email: 'prof@example.test', barbearia: unidade._id });
    servico = await Servico.create({ nome: 'Corte', preco: 30, duracao: 30 });
    await vincularServico(gestor, String(unidade._id), { servico: String(servico._id) });
    body = { nome: 'Plano de teste', descricao: 'Sem dados reais', precoCentavos: 7990, ativo: true, versao: 0, beneficios: [{ servico: String(servico._id), quantidade: 1 }] };
    plano = await salvarPlano(gestor, String(unidade._id), body);
  });
  const solicitar = () => solicitarAssinatura(usuario, String(unidade._id), { plano: String(plano.plano), versao: plano.versao, referencia: randomUUID() });
  const pagamento = a => ({ referencia: randomUUID(), valorCentavos: a.precoCentavos, metodo: 'pix_presencial', dataPagamento: new Date().toISOString(), inicio: partesLocais(new Date(), a.timezone).data, revisao: a.revisao });
  const pagar = (a, p = pagamento(a)) => confirmarPagamentoManual(gestor, String(unidade._id), String(a._id), p);
  const ativar = async () => { const a = await solicitar(); const p = await pagar(a); return { a: await Assinatura.findById(a._id), p }; };
  const criarAtendimento = async (a, p, status = 'em_atendimento') => Agendamento.create({ cliente: cliente._id, barbeiro: barbeiro._id, servico: servico._id, barbearia: unidade._id, dataHora: new Date(), status, cobertura: { assinatura: a._id, periodo: p._id, estado: 'selecionado' } });
  const concluir = item => mudarStatus({ usuario: { perfil: 'barbeiro', email: barbeiro.email }, id: String(item._id), status: 'concluido', pessoal: true });

  await t.test('plano válido tem BRL, versão, preço inteiro e benefícios por unidade', async () => {
    assert.equal(plano.moeda, 'BRL'); assert.equal(plano.versao, 1); assert.equal(plano.beneficios[0].quantidade, 1);
  });
  await t.test('serviço não vinculado à unidade é rejeitado', async () => {
    const s = await Servico.create({ nome: 'Outro', preco: 40, duracao: 30 });
    await assert.rejects(() => salvarPlano(gestor, String(unidade._id), { ...body, beneficios: [{ servico: String(s._id), quantidade: 1 }] }), { status: 422 });
  });
  await t.test('nova versão preserva o preço contratado', async () => {
    const a = await solicitar(); await salvarPlano(gestor, String(unidade._id), { ...body, versao: 1, precoCentavos: 9990 }, String(plano.plano));
    assert.equal((await Assinatura.findById(a._id)).precoCentavos, 7990); assert.equal(await Plano.countDocuments(), 2);
  });
  await t.test('solicitação repetida é idempotente e segunda assinatura aberta é rejeitada', async () => {
    const dados = { plano: String(plano.plano), versao: 1, referencia: randomUUID() };
    const a = await solicitarAssinatura(usuario, String(unidade._id), dados);
    assert.equal(String((await solicitarAssinatura(usuario, String(unidade._id), dados))._id), String(a._id));
    await assert.rejects(solicitar, { status: 409 });
  });
  await t.test('pagamento integral ativa uma única vez', async () => {
    const a = await solicitar(), dados = pagamento(a); const p = await pagar(a, dados); await pagar(a, dados);
    assert.equal(await PeriodoAssinatura.countDocuments(), 1); assert.equal(await EventoAssinatura.countDocuments(), 1);
    assert.equal((await Assinatura.findById(a._id)).status, 'ativa'); assert.equal(p.pagamento.status, 'confirmado');
  });
  await t.test('pagamento insuficiente ou excedente não ativa', async () => {
    const a = await solicitar();
    for (const valorCentavos of [1, 7991]) await assert.rejects(() => pagar(a, { ...pagamento(a), valorCentavos }), { status: 422 });
    assert.equal((await Assinatura.findById(a._id)).status, 'pendente'); assert.equal(await PeriodoAssinatura.countDocuments(), 0);
  });
  await t.test('cliente e profissional não ativam e gestor não opera outra unidade', async () => {
    const a = await solicitar();
    for (const pessoa of [usuario, { perfil: 'barbeiro', email: barbeiro.email }]) await assert.rejects(() => confirmarPagamentoManual(pessoa, String(unidade._id), String(a._id), pagamento(a)), { status: 403 });
    await assert.rejects(() => salvarPlano(gestor, String(outra._id), body), { status: 404 });
  });
  await t.test('cliente não consulta assinatura alheia', async () => {
    const a = await solicitar(); await Cliente.create({ nome: 'Outro', telefone: '000', email: 'outro@example.test' });
    await assert.rejects(() => assinaturaAutorizada({ perfil: 'cliente', email: 'outro@example.test' }, String(unidade._id), String(a._id)), { status: 404 });
  });
  await t.test('renovação manual cria competência separada e repetição não duplica', async () => {
    const { a, p } = await ativar(); const dados = { ...pagamento(a), inicio: p.dataFinalExclusiva };
    const novo = await pagar(a, dados); await pagar(a, dados);
    assert.equal(novo.inicio.toISOString(), p.fim.toISOString()); assert.equal(await PeriodoAssinatura.countDocuments(), 2);
  });
  await t.test('renovações concorrentes não confirmam duas competências', async () => {
    const { a, p } = await ativar();
    const resultados = await Promise.allSettled([pagar(a, { ...pagamento(a), inicio: p.dataFinalExclusiva }), pagar(a, { ...pagamento(a), inicio: p.dataFinalExclusiva })]);
    assert.equal(resultados.filter(r => r.status === 'fulfilled').length, 1); assert.equal(await PeriodoAssinatura.countDocuments(), 2);
  });
  await t.test('expiração é derivada sem renovação silenciosa', async () => {
    const { a, p } = await ativar(); assert.equal(await statusEfetivo(a, p.fim), 'expirada'); assert.equal(await PeriodoAssinatura.countDocuments(), 1);
  });
  await t.test('suspensão bloqueia cobertura e cancelamento é terminal', async () => {
    const { a } = await ativar();
    const suspensa = await alterarAssinatura(gestor, String(unidade._id), String(a._id), { acao: 'suspender', justificativa: 'Solicitação administrativa', referencia: randomUUID(), revisao: a.revisao });
    await assert.rejects(() => coberturaDisponivel({ assinatura: String(a._id), cliente: cliente._id, barbearia: unidade._id, servico: servico._id, dataHora: new Date() }), { status: 422 });
    const cancelada = await alterarAssinatura(gestor, String(unidade._id), String(a._id), { acao: 'cancelar', justificativa: 'Solicitação administrativa', referencia: randomUUID(), revisao: suspensa.revisao });
    await assert.rejects(() => pagar(cancelada), { status: 422 }); assert.equal(cancelada.aberta, false);
  });
  await t.test('pedido de cancelamento do cliente não confirma ação administrativa', async () => {
    const { a } = await ativar(); const r = await solicitarCancelamento(usuario, String(unidade._id), String(a._id));
    assert.ok(r.cancelamentoSolicitadoEm); assert.equal(r.status, 'ativa');
  });
  await t.test('cobertura não consome na reserva, cancelamento ou confirmação', async () => {
    const { a, p } = await ativar();
    await coberturaDisponivel({ assinatura: String(a._id), cliente: cliente._id, barbearia: unidade._id, servico: servico._id, dataHora: new Date() });
    for (const status of ['agendado', 'confirmado', 'cancelado']) { const item = await criarAtendimento(a, p, status); assert.equal(await processarConsumo(item._id), false); }
    assert.equal(await ConsumoAssinatura.countDocuments(), 0);
  });
  await t.test('conclusão consome uma vez e esgotamento gera divergência sem reverter conclusão', async () => {
    const { a, p } = await ativar(); const item = await criarAtendimento(a, p); await concluir(item); await processarConsumo(item._id);
    assert.equal(await ConsumoAssinatura.countDocuments(), 1);
    const outro = await criarAtendimento(a, p); await concluir(outro);
    const final = await Agendamento.findById(outro._id); assert.equal(final.status, 'concluido'); assert.equal(final.cobertura.estado, 'divergente');
    assert.equal(await ConsumoAssinatura.countDocuments(), 1);
  });
  await t.test('consumos concorrentes não ultrapassam limite', async () => {
    const { a, p } = await ativar(); const itens = await Promise.all([criarAtendimento(a, p), criarAtendimento(a, p)]);
    for (const item of itens) await Agendamento.updateOne({ _id: item._id }, { $set: { status: 'concluido', concluidoEm: new Date(), 'cobertura.estado': 'pendente' } });
    await Promise.allSettled(itens.map(item => processarConsumo(item._id)));
    for (const item of itens) await processarConsumo(item._id);
    assert.equal(await ConsumoAssinatura.countDocuments(), 1);
  });
  await t.test('falha no consumo preserva conclusão e pendência sem crédito indevido', async sub => {
    const { a, p } = await ativar(); const item = await criarAtendimento(a, p);
    const mock = sub.mock.method(ConsumoAssinatura, 'create', async () => { throw new Error('falha simulada'); });
    await concluir(item); mock.mock.restore();
    const salvo = await Agendamento.findById(item._id); assert.equal(salvo.status, 'concluido'); assert.equal(salvo.cobertura.estado, 'pendente');
    await processarCredito(item._id); assert.equal(await MovimentoFidelidade.countDocuments(), 0);
    // Equivale à liberação em manutenção somente após os escritores do teste pararem.
    await TravaAgenda.deleteMany({}); await processarConsumo(item._id); assert.equal(await ConsumoAssinatura.countDocuments(), 1);
  });
  await t.test('resposta perdida após consumo é recuperada sem segundo débito', async sub => {
    const { a, p } = await ativar(); const item = await criarAtendimento(a, p);
    const original = ConsumoAssinatura.create.bind(ConsumoAssinatura);
    const mock = sub.mock.method(ConsumoAssinatura, 'create', async dados => { await original(dados); throw new Error('resposta perdida'); });
    await concluir(item); mock.mock.restore(); await TravaAgenda.deleteMany({}); await processarConsumo(item._id);
    assert.equal(await ConsumoAssinatura.countDocuments(), 1); assert.equal((await Agendamento.findById(item._id)).cobertura.estado, 'consumido');
  });
  await t.test('pagamento persistido antes de falha de ativação é reconciliado em novo processo', async sub => {
    const a = await solicitar(); const mock = sub.mock.method(EventoAssinatura, 'create', async () => { throw new Error('interrupção'); });
    await assert.rejects(() => pagar(a)); mock.mock.restore();
    assert.equal(await PeriodoAssinatura.countDocuments(), 1); assert.equal((await Assinatura.findById(a._id)).status, 'pendente');
    await TravaAgenda.deleteMany({});
    const codigo = `import mongoose from 'mongoose'; import { reconciliarEventos } from ${JSON.stringify(new URL('./assinaturas.js', import.meta.url).href)}; import { comTravaAgenda } from ${JSON.stringify(new URL('./travaAgenda.js', import.meta.url).href)}; await mongoose.connect(${JSON.stringify(banco.uri)}); try { await comTravaAgenda(() => reconciliarEventos('${a._id}')); } finally { await mongoose.disconnect(); }`;
    await promisify(execFile)(process.execPath, ['--input-type=module', '-e', codigo], { windowsHide: true });
    await comTravaAgenda(() => reconciliarEventos(a._id)); assert.equal((await Assinatura.findById(a._id)).status, 'ativa'); assert.equal(await PeriodoAssinatura.countDocuments(), 1);
  });
  await t.test('assinatura não gera pontos por padrão; configuração expressa permite', async () => {
    await ProgramaFidelidade.create({ barbearia: unidade._id, versao: 1, vigenteDesde: new Date(0), ativo: true, nome: 'Teste', pontosPorAtendimento: 2, pontosParaRecompensa: 10, beneficio: 'Corte', responsavel: gestor.email });
    const { a, p } = await ativar(); const item = await criarAtendimento(a, p); await concluir(item); assert.equal(await MovimentoFidelidade.countDocuments(), 0);
    await ConsumoAssinatura.deleteMany({}); // fixture isolada libera a cota para o segundo cenário.
    await ProgramaFidelidade.create({ barbearia: unidade._id, versao: 2, vigenteDesde: new Date(1), ativo: true, assinaturaGeraPontos: true, nome: 'Teste', pontosPorAtendimento: 2, pontosParaRecompensa: 10, beneficio: 'Corte', responsavel: gestor.email });
    const segundo = await criarAtendimento(a, p); await concluir(segundo); assert.equal(await MovimentoFidelidade.countDocuments(), 1);
  });
  await t.test('legado sem cobertura não gera consumo e unidade diferente é recusada', async () => {
    const { a } = await ativar(); await assert.rejects(() => coberturaDisponivel({ assinatura: String(a._id), cliente: cliente._id, barbearia: outra._id, servico: servico._id, dataHora: new Date() }), { status: 422 });
    const item = await Agendamento.create({ cliente: cliente._id, barbeiro: barbeiro._id, servico: servico._id, dataHora: new Date(), status: 'concluido' });
    assert.equal(await processarConsumo(item._id), false); assert.equal(await ConsumoAssinatura.countDocuments(), 0);
  });
  await t.test('HTTP protege administração, identidade, unidade e campos de pagamento', async () => {
    const a = await solicitar();
    const app = express(); app.use(express.json());
    app.use((req, res, next) => { req.usuario = { perfil: req.get('x-perfil'), email: req.get('x-email') }; next(); });
    app.use('/api/assinaturas', assinaturaRoutes); app.use(tratarErros);
    const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
    try {
      const base = `http://127.0.0.1:${server.address().port}/api/assinaturas`;
      const chamar = (path, pessoa, method = 'GET', body) => fetch(base + path, { method, headers: { 'x-perfil': pessoa.perfil, 'x-email': pessoa.email, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
      const url = `/${unidade._id}/assinaturas/${a._id}`;
      assert.equal((await chamar(`${url}/pagamentos`, usuario, 'POST', pagamento(a))).status, 403);
      assert.equal((await chamar(`/${unidade._id}/planos`, { perfil: 'barbeiro', email: barbeiro.email })).status, 403);
      assert.equal((await chamar(`/${outra._id}/planos`, gestor, 'POST', body)).status, 404);
      await Cliente.create({ nome: 'Outro', telefone: '000', email: 'alheio@example.test' });
      assert.equal((await chamar(url, { perfil: 'cliente', email: 'alheio@example.test' })).status, 404);
      assert.equal((await chamar(`${url}/pagamentos`, gestor, 'POST', { ...pagamento(a), provedor: 'forjado' })).status, 400);
      assert.equal((await chamar(`/${unidade._id}/assinaturas?cliente=${cliente._id}`, usuario)).status, 400);
      const resposta = await chamar(url, usuario); assert.equal(resposta.status, 200); assert.equal((await resposta.json()).assinatura._id, String(a._id));
    } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
  });
  await t.test('falha de consulta da cobertura não desfaz conclusão', async sub => {
    const { a, p } = await ativar(); const item = await criarAtendimento(a, p);
    const mock = sub.mock.method(Assinatura, 'findOne', () => { throw new Error('falha isolada da assinatura'); });
    await concluir(item); mock.mock.restore();
    const salvo = await Agendamento.findById(item._id); assert.equal(salvo.status, 'concluido'); assert.equal(salvo.cobertura.estado, 'divergente');
    assert.equal(await ConsumoAssinatura.countDocuments(), 0);
  });
  await t.test('iniciar atendimento ainda não consome benefício', async () => {
    const { a, p } = await ativar(); const item = await criarAtendimento(a, p, 'agendado');
    await mudarStatus({ usuario: { perfil: 'barbeiro', email: barbeiro.email }, id: String(item._id), status: 'em_atendimento', pessoal: true });
    assert.equal(await ConsumoAssinatura.countDocuments(), 0);
    assert.equal((await Agendamento.findById(item._id)).cobertura.estado, 'selecionado');
  });
});
