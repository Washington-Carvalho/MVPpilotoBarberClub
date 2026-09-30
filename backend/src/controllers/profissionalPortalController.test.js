import assert from 'node:assert/strict';
import test from 'node:test';
import { Barbeiro } from '../models/Barbeiro.js';
import { Barbearia } from '../models/Barbearia.js';
import { Agendamento } from '../models/Agendamento.js';
import { agendaProfissional, vinculoProfissional } from './profissionalPortalController.js';
import { intervaloDia } from '../services/agendaProfissional.js';

const unidade = { _id: 'unidade', nome: 'Centro', timezone: 'America/Sao_Paulo' };
const profissional = { _id: 'proprio', nome: 'Carlos', barbearia: unidade._id };
const usuario = { perfil: 'barbeiro', email: 'proprio@example.test' };
const resposta = () => ({ json(valor) { this.corpo = valor; } });
function preparar(t, itens = []) {
  t.mock.method(Barbeiro, 'find', filtro => { assert.deepEqual(filtro, { email: usuario.email, ativo: true }); return { limit: async n => { assert.equal(n, 2); return [profissional]; } }; });
  t.mock.method(Barbearia, 'exists', async filtro => { assert.equal(filtro._id, unidade._id); assert.equal(filtro.ativo, true); return unidade; });
  t.mock.method(Barbearia, 'findOne', () => ({ select: async () => unidade }));
  const filtros = [];
  t.mock.method(Agendamento, 'find', filtro => {
    filtros.push(filtro); let deslocamento = 0;
    const q = {
      select(campos) { assert.ok(!campos.includes('preco')); assert.ok(!campos.includes('autor')); return q; },
      populate(campos) { assert.deepEqual(campos.find(c => c.path === 'cliente'), { path: 'cliente', select: 'nome telefone' }); return q; },
      sort(ordem) { assert.deepEqual(ordem, { dataHora: 1, _id: 1 }); return q; },
      skip(n) { deslocamento = n; return q; },
      async limit(n) { assert.ok(n <= 51); return filtro.status ? [] : itens.slice(deslocamento, deslocamento + n); }
    }; return q;
  });
  return filtros;
}
test('agenda pessoal aplica identidade, unidade, data local e ordenação no backend', async t => {
  const filtros = preparar(t, [{ _id: 'a', status: 'cancelado', barbearia: null, historico: [{ acao: 'remarcado', data: 'alteracao', dataAnterior: 'anterior', autor: 'privado' }] }]);
  const res = resposta(); await agendaProfissional({ usuario, query: { data: '2026-09-30' } }, res, assert.fail);
  for (const f of filtros) { assert.equal(f.barbeiro, 'proprio'); assert.deepEqual(f.$or, [{ barbearia: 'unidade' }, { barbearia: null }]); }
  assert.equal(filtros[0].dataHora.$gte.toISOString(), '2026-09-30T03:00:00.000Z');
  assert.equal(filtros[0].dataHora.$lt.toISOString(), '2026-10-01T03:00:00.000Z');
  assert.equal(res.corpo.agendamentos[0].status, 'cancelado');
  assert.equal(res.corpo.agendamentos[0].barbearia, null);
  assert.equal(res.corpo.agendamentos[0].remarcadoEm, 'alteracao');
  assert.equal(res.corpo.agendamentos[0].dataAnterior, 'anterior');
  assert.equal('historico' in res.corpo.agendamentos[0], false);
});
test('consulta sem data usa hoje da unidade; dias anteriores aceitam paginação limitada', async t => {
  preparar(t, [{ _id: 'a' }, { _id: 'b' }, { _id: 'c' }]);
  const res = resposta(); await agendaProfissional({ usuario, query: { pagina: '2', limite: '1' } }, res, assert.fail);
  assert.equal(res.corpo.data, res.corpo.hoje); assert.equal(res.corpo.pagina, 2);
  assert.equal(res.corpo.agendamentos[0]._id, 'b'); assert.equal(res.corpo.temProxima, true);
  await agendaProfissional({ usuario, query: { data: '2020-01-01', pagina: '4', limite: '1' } }, res, assert.fail);
  assert.deepEqual(res.corpo.agendamentos, []); assert.equal(res.corpo.temProxima, false);
});
test('identidade profissional não pode ser substituída pela query', async () => {
  for (const query of [{ barbeiro: 'outro' }, { profissional: 'outro' }, { cliente: 'outro' }, { barbearia: 'alheia' }]) {
    let erro; await agendaProfissional({ usuario, query }, {}, e => { erro = e; }); assert.equal(erro.status, 400);
  }
});
test('gestor com vínculo explícito consulta a própria agenda e exige unidade administrada', async t => {
  preparar(t); t.mock.method(Barbearia, 'exists', async filtro => { assert.equal(filtro.adminEmail, usuario.email); return unidade; });
  const res = resposta(); await agendaProfissional({ usuario: { ...usuario, perfil: 'admin' }, query: {} }, res, assert.fail);
  assert.equal(res.corpo.profissional._id, 'proprio');
});
test('gestor sem vínculo não ganha identidade profissional automaticamente', async t => {
  preparar(t); t.mock.method(Barbeiro, 'find', () => ({ limit: async () => [] }));
  let erro; await vinculoProfissional({ usuario: { ...usuario, perfil: 'admin' } }, {}, e => { erro = e; }); assert.equal(erro.status, 403);
});
test('vínculo inativo, unidade alheia e identidade duplicada são recusados', async t => {
  preparar(t); t.mock.method(Barbearia, 'exists', async () => null);
  let erro; await agendaProfissional({ usuario: { ...usuario, perfil: 'admin' }, query: {} }, {}, e => { erro = e; }); assert.equal(erro.status, 403);
  t.mock.method(Barbeiro, 'find', () => ({ limit: async () => [profissional, profissional] }));
  await agendaProfissional({ usuario, query: {} }, {}, e => { erro = e; }); assert.equal(erro.status, 403);
});
test('intervalo do dia respeita DST de 23 e 25 horas e meia-noite inexistente', () => {
  for (const [data, horas] of [['2026-03-08', 23], ['2026-11-01', 25]]) {
    const { inicio, fim } = intervaloDia(data, 'America/New_York'); assert.equal((fim - inicio) / 3600000, horas);
  }
  assert.equal(intervaloDia('2018-11-04', 'America/Sao_Paulo').inicio.toISOString(), '2018-11-04T03:00:00.000Z');
});
