import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import { agendar, horarios } from './agendamentoPortalController.js';
import { criar, atualizar } from './agendamentoController.js';
import { Cliente } from '../models/Cliente.js';
import { Barbeiro } from '../models/Barbeiro.js';
import { Barbearia } from '../models/Barbearia.js';
import { Servico } from '../models/Servico.js';
import { Agendamento } from '../models/Agendamento.js';
import { ReservaAgenda } from '../models/ReservaAgenda.js';
import { TravaAgenda } from '../models/TravaAgenda.js';

const ids = Object.fromEntries(['cliente', 'barbeiro', 'barbearia', 'servico'].map(campo => [campo, new mongoose.Types.ObjectId()]));
const usuario = { perfil: 'cliente', email: 'proprio@example.test' };
const body = () => ({ barbearia: String(ids.barbearia), barbeiro: String(ids.barbeiro), servico: String(ids.servico), dataHora: '2099-05-11T13:00:00.000Z', observacoes: '' });
const resposta = () => ({ codigo: 200, corpo: null, status(codigo) { this.codigo = codigo; return this; }, json(corpo) { this.corpo = corpo; return this; } });
const falhar = erro => { throw erro; };

function simular(t, { unidadeAtiva = true, profissionalAtivo = true, conflito = false, falhaGravacao = false } = {}) {
  t.mock.method(Barbearia, 'distinct', async () => [ids.barbearia]);
  t.mock.method(Barbeiro, 'distinct', async () => [ids.barbeiro]);
  t.mock.method(Agendamento, 'distinct', async () => [ids.cliente]);
  t.mock.method(TravaAgenda, 'create', async () => ({}));
  t.mock.method(TravaAgenda, 'deleteOne', async () => ({}));
  t.mock.method(Agendamento, 'findById', () => ({ select: async () => null }));
  t.mock.method(Cliente, 'findOne', async filtro => {
    assert.deepEqual(filtro, { email: usuario.email, ativo: true });
    return { _id: ids.cliente };
  });
  t.mock.method(Barbeiro, 'findOne', filtro => {
    assert.equal(filtro.ativo, true);
    return { select: async () => profissionalAtivo ? { _id: ids.barbeiro, barbearia: ids.barbearia } : null };
  });
  t.mock.method(Barbearia, 'findOne', filtro => {
    assert.equal(filtro.ativo, true);
    return { select: async () => unidadeAtiva ? { _id: ids.barbearia } : null };
  });
  t.mock.method(Servico, 'findOne', async filtro => {
    assert.equal(filtro.ativo, true);
    return { _id: ids.servico, duracao: 30 };
  });
  t.mock.method(Servico, 'findById', () => ({ select: async () => ({ duracao: 30 }) }));
  t.mock.method(Agendamento, 'find', () => ({ populate: async () => conflito ? [{ dataHora: body().dataHora, servico: { duracao: 30 } }] : [] }));
  t.mock.method(ReservaAgenda, 'find', () => ({ select: async () => [] }));
  const reservas = t.mock.method(ReservaAgenda, 'insertMany', async () => []);
  const liberar = t.mock.method(ReservaAgenda, 'deleteMany', async () => ({}));
  const gravar = t.mock.method(Agendamento, 'create', async dados => {
    if (falhaGravacao) throw new Error('Falha simulada de persistência');
    const item = new Agendamento(dados);
    await item.validate();
    item.populate = async () => item;
    return item;
  });
  return { gravar, reservas, liberar };
}

test('criação válida grava unidade derivada, cliente da sessão e mantém reserva por duração', async t => {
  const { gravar, reservas } = simular(t);
  const res = resposta();
  await agendar({ usuario, body: body() }, res, falhar);
  assert.equal(res.codigo, 201);
  assert.equal(String(res.corpo.barbearia), String(ids.barbearia));
  assert.equal(String(gravar.mock.calls[0].arguments[0].cliente), String(ids.cliente));
  assert.equal(String(gravar.mock.calls[0].arguments[0].barbearia), String(ids.barbearia));
  assert.equal(reservas.mock.calls[0].arguments[0].length, 30);
});

for (const [nome, alterar, configuracao, codigo] of [
  ['profissional de outra unidade', b => ({ ...b, barbearia: String(new mongoose.Types.ObjectId()) }), {}, 400],
  ['unidade inativa ou inexistente', b => b, { unidadeAtiva: false }, 404],
  ['profissional inativo ou inexistente', b => b, { profissionalAtivo: false }, 400],
  ['unidade ausente', b => { delete b.barbearia; return b; }, {}, 400],
  ['unidade malformada', b => ({ ...b, barbearia: 'principal' }), {}, 400],
  ['serviço malformado', b => ({ ...b, servico: { $ne: '' } }), {}, 400],
  ['cliente arbitrário no corpo', b => ({ ...b, cliente: String(new mongoose.Types.ObjectId()) }), {}, 400],
  ['sobreposição já protegida', b => b, { conflito: true }, 409]
]) {
  test(`criação rejeita ${nome} antes de reservar/gravar`, async t => {
    const { gravar, reservas } = simular(t, configuracao);
    const res = resposta();
    await agendar({ usuario, body: alterar(body()) }, res, falhar);
    assert.equal(res.codigo, codigo);
    assert.equal(gravar.mock.callCount(), 0);
    assert.equal(reservas.mock.callCount(), 0);
  });
}

test('falha na gravação mantém compensação das reservas existentes', async t => {
  const { liberar } = simular(t, { falhaGravacao: true });
  let recebido;
  await agendar({ usuario, body: body() }, resposta(), erro => { recebido = erro; });
  assert.equal(recebido.message, 'Falha simulada de persistência');
  const ultima = liberar.mock.calls.at(-1).arguments[0];
  assert.ok(ultima.agendamento);
  assert.ok(ultima.operacao); // Compensa somente as novas reservas desta tentativa.
});

test('consulta de horários valida o contexto e mantém a lista existente', async t => {
  simular(t);
  const res = resposta();
  await horarios({ usuario, query: { ...body(), data: '2099-05-11' } }, res, falhar);
  assert.equal(res.codigo, 200);
  assert.ok(res.corpo.length > 0);
});

test('consulta de horários também rejeita profissional de outra unidade', async t => {
  simular(t);
  const res = resposta();
  await horarios({ usuario, query: { ...body(), barbearia: String(new mongoose.Types.ObjectId()), data: '2099-05-11' } }, res, falhar);
  assert.equal(res.codigo, 400);
});

test('cadastro administrativo legado deriva e grava a unidade do profissional', async t => {
  const { gravar } = simular(t);
  for (const model of [Cliente, Barbeiro, Servico]) t.mock.method(model, 'exists', async () => ({ _id: 'existe' }));
  t.mock.method(Barbearia, 'exists', async filtro => {
    assert.equal(filtro.adminEmail, 'gestor@example.test');
    return { _id: ids.barbearia };
  });
  const dados = body(); delete dados.barbearia; dados.cliente = String(ids.cliente);
  const res = resposta();
  await criar({ usuario: { perfil: 'admin', email: 'gestor@example.test' }, body: dados }, res, falhar);
  assert.equal(res.codigo, 201);
  assert.equal(String(gravar.mock.calls[0].arguments[0].barbearia), String(ids.barbearia));
});

test('alteração administrativa não troca profissional por outra unidade mesmo ao cancelar', async t => {
  simular(t);
  t.mock.method(Barbeiro, 'exists', async () => ({ _id: ids.barbeiro }));
  const original = { _id: new mongoose.Types.ObjectId(), cliente: ids.cliente, servico: ids.servico, dataHora: body().dataHora, updatedAt: new Date(), barbeiro: new mongoose.Types.ObjectId(), barbearia: new mongoose.Types.ObjectId(), status: 'agendado' };
  t.mock.method(Agendamento, 'findById', async () => original);
  t.mock.method(Barbearia, 'exists', async () => ({ _id: ids.barbearia }));
  t.mock.method(Cliente, 'exists', async () => ({ _id: ids.cliente }));
  const atualizarBanco = t.mock.method(Agendamento, 'findByIdAndUpdate', () => { throw new Error('Não deve alterar'); });
  let erro;
  await atualizar({ params: { id: String(new mongoose.Types.ObjectId()) }, usuario: { perfil: 'admin', email: 'gestor@example.test' }, body: { barbeiro: String(ids.barbeiro), status: 'cancelado' } }, resposta(), e => { erro = e; });
  assert.equal(erro.status, 400);
  assert.equal(atualizarBanco.mock.callCount(), 0);
});
