import assert from 'node:assert/strict';
import test from 'node:test';
import { Cliente } from '../models/Cliente.js';
import { Agendamento } from '../models/Agendamento.js';
import { Barbeiro } from '../models/Barbeiro.js';
import { Servico } from '../models/Servico.js';
import { areaCliente, atualizarCliente } from './clientePortalController.js';
import { validarPerfil } from '../services/perfilCliente.js';

const usuario = { perfil: 'cliente', email: 'proprio@example.test' };
const resposta = () => ({ codigo: 200, corpo: null, status(valor) { this.codigo = valor; return this; }, json(valor) { this.corpo = valor; return this; } });
const cadastro = () => new Cliente({ nome: 'Cliente', telefone: '11999999999', email: usuario.email });

test('cliente consulta somente seu perfil e perfil não carrega agendamentos', async t => {
  t.mock.method(Cliente, 'findOne', filtro => {
    assert.deepEqual(filtro, { email: usuario.email, ativo: true });
    return { select: async campos => { assert.equal(campos, '+endereco'); return cadastro(); } };
  });
  const agenda = t.mock.method(Agendamento, 'find', () => { throw new Error('Não deveria consultar histórico.'); });
  const res = resposta();
  await areaCliente({ usuario, query: { visao: 'perfil', id: 'outro-cliente' } }, res, erro => { throw erro; });
  assert.equal(res.corpo.cliente.email, usuario.email);
  assert.deepEqual(res.corpo.agendamentos, []);
  assert.equal(agenda.mock.callCount(), 0);
  assert.equal(res.corpo.cliente.observacoes, undefined);
});

test('endereço é normalizado e gravado apenas na identidade da sessão', async t => {
  t.mock.method(Cliente, 'findOneAndUpdate', (filtro, alteracao, opcoes) => {
    assert.deepEqual(filtro, { email: usuario.email, ativo: true });
    assert.equal(opcoes.runValidators, true);
    assert.equal(alteracao.$set.endereco.cep, '01001000');
    assert.equal(alteracao.$set.endereco.estado, 'SP');
    assert.equal(alteracao.$set.endereco.cidade, 'São Paulo');
    return { select: async () => new Cliente({ ...cadastro().toObject(), ...alteracao.$set }) };
  });
  const res = resposta();
  await atualizarCliente({ usuario, body: { endereco: { cep: ' 01001-000 ', cidade: ' São Paulo ', estado: 'sp', latitude: -23.55, longitude: -46.63 } } }, res, erro => { throw erro; });
  assert.equal(res.codigo, 200);
  assert.equal(res.corpo.endereco.latitude, -23.55);
});

test('IDs arbitrários, e-mail e operadores não podem mudar o dono do endereço', async t => {
  const escrita = t.mock.method(Cliente, 'findOneAndUpdate', () => { throw new Error('Não deveria gravar.'); });
  for (const body of [{ id: 'outro', endereco: {} }, { _id: 'outro', endereco: {} }, { email: 'outro@example.test' }, { $set: { nome: 'Outro' } }, { endereco: { $set: { cidade: 'Outra' } } }]) {
    const res = resposta();
    await atualizarCliente({ usuario, body }, res, erro => { throw erro; });
    assert.equal(res.codigo, 400);
  }
  assert.equal(escrita.mock.callCount(), 0);
});

test('campos opcionais vazios e coordenadas zero funcionam', () => {
  const vazio = validarPerfil({ endereco: { bairro: ' ', latitude: '', longitude: ' ' } });
  assert.deepEqual(vazio.erros, []);
  assert.equal(vazio.dados.endereco.bairro, '');
  assert.equal(vazio.dados.endereco.latitude, null);
  assert.deepEqual(validarPerfil({ endereco: {} }).erros, []);
  assert.deepEqual(validarPerfil({ endereco: { latitude: 0, longitude: 0 } }).erros, []);
});

for (const [nome, endereco] of [
  ['latitude acima do limite', { latitude: 91, longitude: 0 }],
  ['latitude abaixo do limite', { latitude: -91, longitude: 0 }],
  ['longitude acima do limite', { latitude: 0, longitude: 181 }],
  ['longitude abaixo do limite', { latitude: 0, longitude: -181 }],
  ['coordenada textual', { latitude: '12', longitude: 0 }],
  ['coordenada não finita', { latitude: Infinity, longitude: 0 }],
  ['coordenada isolada', { latitude: 12 }],
  ['texto longo', { cidade: 'a'.repeat(101) }],
  ['tipo inválido', { logradouro: {} }],
  ['CEP inválido', { cep: 'abc' }],
  ['UF inválida', { estado: '123' }]
]) {
  test(`perfil rejeita ${nome}`, () => assert.ok(validarPerfil({ endereco }).erros.length));
}

test('schema preserva cliente antigo sem endereço e restringe coordenadas', async () => {
  const cliente = cadastro();
  await assert.doesNotReject(() => cliente.validate());
  assert.equal(cliente.endereco.cidade, '');
  assert.equal(Cliente.schema.path('endereco').options.select, false);
  cliente.endereco = { latitude: 91, longitude: 0 };
  await assert.rejects(() => cliente.validate());
  cliente.endereco = { latitude: 0 };
  await assert.rejects(() => cliente.validate());
});

test('perfil inexistente retorna 404 em consulta e edição', async t => {
  t.mock.method(Cliente, 'findOne', () => ({ select: async () => null }));
  t.mock.method(Cliente, 'findOneAndUpdate', () => ({ select: async () => null }));
  const leitura = resposta(), escrita = resposta();
  await areaCliente({ usuario, query: { visao: 'perfil' } }, leitura, erro => { throw erro; });
  await atualizarCliente({ usuario, body: { endereco: {} } }, escrita, erro => { throw erro; });
  assert.equal(leitura.codigo, 404);
  assert.equal(escrita.codigo, 404);
});

test('Home consulta somente o próximo agendamento ativo', async t => {
  const cliente = cadastro();
  t.mock.method(Cliente, 'findOne', () => ({ select: async () => cliente }));
  t.mock.method(Agendamento, 'find', filtro => {
    assert.equal(String(filtro.cliente), String(cliente._id));
    assert.deepEqual(filtro.status, { $in: ['agendado', 'confirmado'] });
    assert.ok(filtro.dataHora.$gte instanceof Date);
    return { populate: () => ({ sort: ordem => {
      assert.deepEqual(ordem, { dataHora: 1 });
      return { limit: async limite => { assert.equal(limite, 1); return []; } };
    } }) };
  });
  const res = resposta();
  await areaCliente({ usuario, query: { visao: 'inicio' } }, res, erro => { throw erro; });
  assert.equal(res.codigo, 200);
});

test('aba Agendar mantém serviços globais sem carregar profissionais globalmente', async t => {
  t.mock.method(Cliente, 'findOne', () => ({ select: async () => cadastro() }));
  t.mock.method(Servico, 'find', async filtro => { assert.deepEqual(filtro, { ativo: true }); return []; });
  const profissionais = t.mock.method(Barbeiro, 'find', () => { throw new Error('Consulta global proibida.'); });
  await areaCliente({ usuario, query: { visao: 'agendar' } }, resposta(), erro => { throw erro; });
  assert.equal(profissionais.mock.callCount(), 0);
});
