import assert from 'node:assert/strict';
import { Agendamento } from '../src/models/Agendamento.js';
import { Barbeiro } from '../src/models/Barbeiro.js';
import { ReservaAgenda } from '../src/models/ReservaAgenda.js';
import { vincularGestor } from '../src/controllers/vinculoGestorController.js';
import { agendaProfissional, vinculoProfissional } from '../src/controllers/profissionalPortalController.js';
import { profissionaisDaUnidade } from '../src/controllers/catalogoController.js';
import { salvarAgendamento, mudarStatus } from '../src/services/operacoesAgenda.js';

// Invocado somente pelo runner que cria seu próprio mongod; não abre conexão nem lê .env.
export async function verificarProfissionalIsolado({ clientes, unidades, profissionais, servico }) {
  const gestor = { perfil: 'admin', email: 'gestor@example.test' };
  const outro = { perfil: 'barbeiro', email: 'profissional@example.test' };
  const chamar = async (controller, req) => {
    let resposta;
    await controller(req, { json: valor => { resposta = valor; } }, erro => { throw erro; });
    return resposta;
  };
  await assert.rejects(() => chamar(vinculoProfissional, { usuario: gestor }), { status: 403 });
  const quantidade = await Barbeiro.countDocuments();
  await chamar(vincularGestor, { usuario: gestor, params: { id: String(profissionais[0]._id) }, body: {} });
  assert.equal(await Barbeiro.countDocuments(), quantidade); // Nenhum cadastro duplicado.
  await Barbeiro.updateOne({ _id: profissionais[1]._id }, { email: outro.email });
  const vinculo = await chamar(vinculoProfissional, { usuario: gestor });
  assert.equal(String(vinculo.profissional._id), String(profissionais[0]._id));
  const catalogo = await chamar(profissionaisDaUnidade, { params: { barbearia: String(unidades[0]._id) } });
  assert.ok(catalogo.some(p => String(p._id) === String(profissionais[0]._id)));
  assert.ok(catalogo.every(p => String(p.barbearia) === String(unidades[0]._id)));

  const dados = { barbearia: String(unidades[0]._id), barbeiro: String(profissionais[0]._id), servico: String(servico._id), dataHora: '2099-05-11T16:00:00Z' };
  const cliente = { perfil: 'cliente', email: clientes[0].email };
  const novo = await salvarAgendamento({ usuario: cliente, cliente: clientes[0]._id, body: dados });
  await salvarAgendamento({ usuario: cliente, cliente: clientes[0]._id, id: String(novo._id), body: { ...dados, dataHora: '2099-05-12T17:00:00Z', versao: novo.updatedAt.toISOString() } });
  const consultar = (usuario, data, limite = '20') => chamar(agendaProfissional, { usuario, query: { data, limite } });
  assert.ok(!(await consultar(gestor, '2099-05-11')).agendamentos.some(a => String(a._id) === String(novo._id)));
  const remarcado = (await consultar(gestor, '2099-05-12')).agendamentos.find(a => String(a._id) === String(novo._id));
  assert.ok(remarcado.remarcadoEm); assert.equal(remarcado.dataHora.toISOString(), '2099-05-12T17:00:00.000Z');
  await mudarStatus({ usuario: cliente, cliente: clientes[0]._id, id: String(novo._id), status: 'cancelado' });
  assert.equal((await consultar(gestor, '2099-05-12')).agendamentos[0].status, 'cancelado');

  // Fixtures antigas exclusivamente no banco descartável permitem validar ações sem relógio falso.
  const antigo = await Agendamento.create({ cliente: clientes[0]._id, barbeiro: profissionais[0]._id, servico: servico._id, dataHora: new Date('2020-02-01T13:00:00Z'), duracaoMinutos: 30, status: 'agendado' });
  const alterar = (usuario, status) => mudarStatus({ usuario, id: String(antigo._id), status, pessoal: true });
  const disputas = await Promise.allSettled([alterar(gestor, 'em_atendimento'), alterar(gestor, 'em_atendimento')]);
  assert.equal(disputas.filter(r => r.status === 'fulfilled').length, 1);
  const emCurso = (await consultar(gestor, '2020-02-01')).agendamentos[0];
  assert.equal(emCurso.status, 'em_atendimento'); assert.equal(emCurso.barbearia, null); assert.ok(emCurso.iniciadoEm);
  assert.deepEqual(Object.keys(emCurso.cliente.toObject()).sort(), ['_id', 'nome', 'telefone']);
  assert.equal(emCurso.historico, undefined);
  await assert.rejects(() => alterar(outro, 'concluido'), { status: 404 });
  await alterar(gestor, 'concluido');
  await assert.rejects(() => alterar(gestor, 'concluido'), { status: 400 });
  const final = (await consultar(gestor, '2020-02-01')).agendamentos[0];
  assert.ok(final.concluidoEm); assert.equal(final.status, 'concluido');
  assert.equal(await ReservaAgenda.countDocuments({ agendamento: antigo._id }), 0);
  assert.equal((await consultar(outro, '2020-02-01')).agendamentos.length, 0);
}
