import assert from 'node:assert/strict';
import test from 'node:test';
import { Barbearia } from '../models/Barbearia.js';
import { Barbeiro } from '../models/Barbeiro.js';
import { atualizar, listar, validarEdicao } from './barbeariaController.js';

function resposta() {
  return { codigo: 200, corpo: null, status(valor) { this.codigo = valor; return this; }, json(valor) { this.corpo = valor; return this; } };
}
const usuario = { perfil: 'admin', email: 'gestor@example.test' };
const legado = { nome: 'Teste', endereco: 'Rua A', bairro: 'Centro', cidade: 'São Paulo', adminEmail: usuario.email };

test('entrada não permite trocar responsável, permissões ou injetar operadores MongoDB', () => {
  for (const body of [{ adminEmail: 'outro@example.test' }, { recepcaoEmails: [] }, { $set: { ativo: false } }, { nome: { $ne: '' } }, { latitude: '10' }, { diasFuncionamento: ['1'] }, { ativo: 'false' }, {}, []]) {
    assert.ok(validarEdicao(body).length > 0);
  }
  assert.deepEqual(validarEdicao({ nome: 'Nova unidade', latitude: null, longitude: null }), []);
});

test('gestor alterando um ID de outra unidade recebe 404 sem escrita', async t => {
  const consulta = t.mock.method(Barbearia, 'findOne', async filtro => {
    assert.equal(filtro._id, 'unidade-de-outro-gestor');
    assert.equal(filtro.adminEmail, usuario.email);
    return null;
  });
  const escrita = t.mock.method(Barbearia, 'findOneAndUpdate', async () => { throw new Error('Não deveria gravar.'); });
  const res = resposta();
  await atualizar({ usuario, params: { id: 'unidade-de-outro-gestor' }, body: { nome: 'Tentativa' } }, res, erro => { throw erro; });
  assert.equal(res.codigo, 404);
  assert.equal(consulta.mock.callCount(), 1);
  assert.equal(escrita.mock.callCount(), 0);
});

test('atualização autorizada normaliza CEP e protege a versão consultada', async t => {
  const unidade = new Barbearia({ ...legado, updatedAt: new Date('2026-01-01T12:00:00Z') });
  t.mock.method(Barbearia, 'findOne', async () => unidade);
  t.mock.method(Barbearia, 'findOneAndUpdate', async (filtro, alteracao) => {
    assert.equal(filtro.adminEmail, usuario.email);
    assert.equal(filtro.updatedAt.getTime(), unidade.updatedAt.getTime());
    assert.equal(alteracao.$set.cep, '01001000');
    assert.equal(alteracao.$set.adminEmail, undefined);
    return unidade;
  });
  t.mock.method(Barbeiro, 'countDocuments', async filtro => {
    assert.equal(filtro.ativo, true);
    assert.equal(String(filtro.barbearia), String(unidade._id));
    return 3;
  });
  const res = resposta();
  await atualizar({ usuario, params: { id: String(unidade._id) }, body: { cep: '01001-000' } }, res, erro => { throw erro; });
  assert.equal(res.codigo, 200);
  assert.equal(res.corpo.quantidadeBarbeiros, 3);
  assert.equal(res.corpo.adminEmail, undefined);
  assert.equal(res.corpo.recepcaoEmails, undefined);
});

test('edição cruzada inválida não chega à escrita', async t => {
  const unidade = new Barbearia(legado);
  t.mock.method(Barbearia, 'findOne', async () => unidade);
  const escrita = t.mock.method(Barbearia, 'findOneAndUpdate', async () => null);
  let recebido;
  await atualizar({ usuario, params: { id: String(unidade._id) }, body: { horarioFechamento: '08:00' } }, resposta(), erro => { recebido = erro; });
  assert.equal(recebido.name, 'ValidationError');
  assert.equal(escrita.mock.callCount(), 0);
});

test('alteração concorrente retorna conflito', async t => {
  const unidade = new Barbearia(legado);
  t.mock.method(Barbearia, 'findOne', async () => unidade);
  t.mock.method(Barbearia, 'findOneAndUpdate', async () => null);
  const res = resposta();
  await atualizar({ usuario, params: { id: String(unidade._id) }, body: { nome: 'Novo nome' } }, res, erro => { throw erro; });
  assert.equal(res.codigo, 409);
});

test('listagem conta profissionais apenas nas unidades autorizadas', async t => {
  const unidade = new Barbearia(legado);
  t.mock.method(Barbearia, 'find', filtro => {
    assert.deepEqual(filtro, { adminEmail: usuario.email });
    return { sort: async () => [unidade] };
  });
  t.mock.method(Barbeiro, 'aggregate', async pipeline => {
    assert.deepEqual(pipeline[0].$match.barbearia.$in, [unidade._id]);
    return [{ _id: unidade._id, total: 2 }];
  });
  const res = resposta();
  await listar({ usuario }, res, erro => { throw erro; });
  assert.equal(res.corpo.length, 1);
  assert.equal(res.corpo[0].quantidadeBarbeiros, 2);
});
