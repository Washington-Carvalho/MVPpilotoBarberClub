// Verificação somente de leitura. Não inicia o servidor, não cria índices e não grava documentos.
import 'dotenv/config';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

mongoose.set('autoIndex', false);
mongoose.set('autoCreate', false);

try {
  if (!process.env.MONGODB_URI) throw new Error('Banco não configurado');
  await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 5000 });
  const { catalogo } = await import('../src/controllers/catalogoController.js');
  const { areaCliente } = await import('../src/controllers/clientePortalController.js');
  const { Barbearia } = await import('../src/models/Barbearia.js');
  const { Cliente } = await import('../src/models/Cliente.js');
  let catalogoObtido;
  await catalogo({}, { json: valor => { catalogoObtido = valor; } }, erro => { throw erro; });
  assert.equal(catalogoObtido.barbearias.length, await Barbearia.countDocuments({ ativo: true }));
  for (const unidade of catalogoObtido.barbearias) {
    for (const campo of ['adminEmail', 'recepcaoEmails', 'expedienteObservacoes']) assert.equal(Object.hasOwn(unidade, campo), false);
  }
  const email = (process.env.CLIENTE_EMAIL || 'cliente@barberclub.com').trim().toLowerCase();
  const cliente = await Cliente.findOne({ email, ativo: true });
  const resultado = { mongo: 'conectado', modo: 'somente leitura', catalogo: 'aprovado', unidadesAtivas: catalogoObtido.barbearias.length, perfil: 'sem cliente configurado na base', enderecoForaDoPerfil: 'não verificado' };
  if (cliente) {
    assert.equal(cliente.endereco, undefined);
    resultado.enderecoForaDoPerfil = 'oculto';
    for (const visao of ['perfil', 'inicio']) {
      let resposta;
      await areaCliente({ usuario: { perfil: 'cliente', email }, query: { visao } }, { json: valor => { resposta = valor; }, status: () => { throw new Error('Perfil indisponível'); } }, erro => { throw erro; });
      assert.equal(String(resposta.cliente._id), String(cliente._id));
      assert.ok(resposta.agendamentos.length <= (visao === 'inicio' ? 1 : 0));
    }
    resultado.perfil = 'consulta própria e resumo aprovados';
  }
  console.log(JSON.stringify(resultado));
} catch (erro) {
  // Não imprimir mensagens do driver, pois podem conter detalhes da conexão.
  console.log(JSON.stringify({ mongo: 'verificação não concluída', tipo: erro?.name || 'Erro', semGravacoes: true }));
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
