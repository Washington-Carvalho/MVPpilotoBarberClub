// Integração isolada: NÃO carrega dotenv e NÃO usa MONGODB_URI do projeto.
// Requer mongod instalado. Cria banco descartável em processo/porta/diretório próprios.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import net from 'node:net';
import mongoose from 'mongoose';
import { Agendamento } from '../src/models/Agendamento.js';
import { ReservaAgenda } from '../src/models/ReservaAgenda.js';
import { TravaAgenda } from '../src/models/TravaAgenda.js';
import { Cliente } from '../src/models/Cliente.js';
import { Barbearia } from '../src/models/Barbearia.js';
import { Barbeiro } from '../src/models/Barbeiro.js';
import { Servico } from '../src/models/Servico.js';
import { salvarAgendamento, mudarStatus } from '../src/services/operacoesAgenda.js';
import { recuperarAgenda } from '../src/services/recuperarAgenda.js';
import { historicoCliente } from '../src/controllers/historicoClienteController.js';
import { verificarProfissionalIsolado } from '../support/verificarProfissionalIsolado.js';

const raizTemporaria = await realpath(tmpdir());
const diretorio = await mkdtemp(path.join(raizTemporaria, 'barberclub-agenda-test-'));
const portaLivre = net.createServer();
portaLivre.listen(0, '127.0.0.1'); await once(portaLivre, 'listening');
const porta = portaLivre.address().port;
await new Promise(resolve => portaLivre.close(resolve));
let processo;
try {
  processo = spawn(process.env.MONGOD_BIN || 'mongod', ['--dbpath', diretorio, '--bind_ip', '127.0.0.1', '--port', String(porta), '--quiet'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('MongoDB isolado não iniciou')), 15000);
    processo.once('error', reject);
    processo.once('exit', () => reject(new Error('MongoDB isolado encerrou antes do teste')));
    processo.stdout.on('data', dados => { if (String(dados).includes('Waiting for connections')) { clearTimeout(timeout); resolve(); } });
    processo.stderr.on('data', () => {}); // Não imprime saída bruta do processo.
  });
  await mongoose.connect(`mongodb://127.0.0.1:${porta}/barberclub_agenda_test`, { serverSelectionTimeoutMS: 5000 });
  await Promise.all([Agendamento, ReservaAgenda, TravaAgenda, Cliente, Barbearia, Barbeiro, Servico].map(model => model.init()));
  const clientes = await Cliente.create([{ nome: 'Teste A', telefone: '00000000000', email: 'a@example.test' }, { nome: 'Teste B', telefone: '00000000000', email: 'b@example.test' }]);
  const unidades = await Barbearia.create(['A', 'B'].map(nome => ({ nome, endereco: 'Rua de teste', bairro: 'Teste', cidade: 'Teste', adminEmail: 'gestor@example.test', diasFuncionamento: [0, 1, 2, 3, 4, 5, 6] })));
  const profissionais = await Barbeiro.create(unidades.map((u, i) => ({ nome: `Teste ${i}`, barbearia: u._id })));
  const servico = await Servico.create({ nome: 'Corte de teste', duracao: 30, preco: 35 });
  const usuario = { perfil: 'cliente', email: 'teste@example.test' };
  const body = (i, hora) => ({ barbearia: String(unidades[i]._id), barbeiro: String(profissionais[i]._id), servico: String(servico._id), dataHora: `2099-05-11T${hora}:00.000Z` });
  const salvar = (cliente, dados, id) => salvarAgendamento({ usuario, cliente: cliente._id, body: dados, id });
  const primeira = await Promise.allSettled(clientes.map(cliente => salvar(cliente, body(0, '13:00'))));
  assert.equal(primeira.filter(x => x.status === 'fulfilled').length, 1);
  assert.equal(await Agendamento.countDocuments(), 1);
  assert.equal(await ReservaAgenda.countDocuments(), 30);
  const original = primeira.find(x => x.status === 'fulfilled').value;
  const dono = clientes.find(c => String(c._id) === String(original.cliente));
  await assert.rejects(() => salvar(dono, body(1, '13:15')), { status: 409 });
  const nova = await salvar(dono, { ...body(1, '14:00'), versao: original.updatedAt.toISOString() }, String(original._id));
  assert.equal(await Agendamento.countDocuments(), 1);
  assert.equal(await ReservaAgenda.countDocuments({ barbeiro: profissionais[0]._id }), 0);
  assert.equal(await ReservaAgenda.countDocuments({ barbeiro: profissionais[1]._id }), 30);
  await assert.rejects(() => salvar(dono, { ...body(0, '22:00'), versao: nova.updatedAt.toISOString() }, String(nova._id)), { status: 422 });
  assert.equal((await Agendamento.findById(nova._id)).dataHora.toISOString(), nova.dataHora.toISOString());
  await mudarStatus({ usuario, cliente: dono._id, id: String(nova._id), status: 'cancelado' });
  assert.equal(await ReservaAgenda.countDocuments(), 0);
  const concorrenciaCliente = await Promise.allSettled([salvar(dono, body(0, '15:00')), salvar(dono, body(1, '15:00'))]);
  assert.equal(concorrenciaCliente.filter(x => x.status === 'fulfilled').length, 1);
  assert.equal(await TravaAgenda.countDocuments(), 0);
  // Simula queda após reservar o novo intervalo, antes da gravação.
  const antes = await Agendamento.find().lean();
  await ReservaAgenda.create({ barbeiro: profissionais[0]._id, minuto: new Date('2099-05-11T17:00:00Z'), agendamento: new mongoose.Types.ObjectId(), operacao: 'interrompida' });
  await TravaAgenda.create({ _id: 'agenda', operacao: 'interrompida' });
  await recuperarAgenda({ operacao: 'interrompida', confirmarEscritoresParados: true });
  assert.deepEqual(await Agendamento.find().lean(), antes);
  assert.equal(await ReservaAgenda.countDocuments(), 30);
  assert.equal(await TravaAgenda.countDocuments(), 0);
  // Histórico real paginado, incluindo legado sem unidade, sem vazar outro cliente.
  await Agendamento.create([1, 2, 3].map(dia => ({ cliente: dono._id, barbeiro: profissionais[0]._id, servico: servico._id, dataHora: new Date(`2020-01-0${dia}T13:00:00Z`), status: 'concluido' })));
  const alheio = clientes.find(c => String(c._id) !== String(dono._id));
  await Agendamento.create({ cliente: alheio._id, barbeiro: profissionais[0]._id, servico: servico._id, dataHora: new Date('2020-01-04T13:00:00Z'), status: 'concluido' });
  const paginas = [];
  for (const pagina of [1, 2]) {
    await historicoCliente({ usuario: { email: dono.email }, query: { pagina: String(pagina), limite: '2', cliente: String(alheio._id) } }, { json: r => paginas.push(r) }, e => { throw e; });
  }
  assert.equal(paginas[0].temProxima, true); assert.equal(paginas[1].temProxima, false);
  assert.equal(paginas.flatMap(p => p.itens).length, 4); // Inclui cancelado futuro.
  assert.equal(paginas[1].itens[0].barbearia, null);
  assert.ok(paginas.flatMap(p => p.itens).every(item => !item.cliente));
  await verificarProfissionalIsolado({ clientes, unidades, profissionais, servico });
  console.log(JSON.stringify({ ambiente: 'MongoDB temporário isolado', concorrenciaProfissional: 'aprovada', concorrenciaCliente: 'aprovada', remarcacao: 'aprovada', falhaPreservaOriginal: 'aprovada', recuperacaoTrava: 'aprovada', historicoPaginado: 'aprovado', cancelamentoLibera: 'aprovado', gestorProfissional: 'aprovado', agendaProfissional: 'aprovada', transicoesConcorrentes: 'aprovadas', bancoDoProjeto: 'não acessado' }));
} catch (erro) {
  console.log(JSON.stringify({ integracaoIsolada: 'falhou', tipo: erro.name, mensagem: erro.message }));
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
  if (processo && processo.exitCode === null) {
    const terminou = once(processo, 'exit'); processo.kill(); await terminou;
  }
  const resolvido = await realpath(diretorio);
  if (path.dirname(resolvido) !== raizTemporaria || !path.basename(resolvido).startsWith('barberclub-agenda-test-')) throw new Error('Diretório temporário inesperado');
  await rm(resolvido, { recursive: true, force: true });
}
