// Somente leitura: não inicia servidor, não executa login/upsert nem cria índices.
import 'dotenv/config';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
mongoose.set('autoIndex', false);
mongoose.set('autoCreate', false);

try {
  if (!process.env.MONGODB_URI) throw new Error('Banco não configurado');
  await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 5000 });
  const { catalogo, profissionaisDaUnidade } = await import('../src/controllers/catalogoController.js');
  const { Barbeiro } = await import('../src/models/Barbeiro.js');
  const { Agendamento } = await import('../src/models/Agendamento.js');
  const { contextoAgendamento } = await import('../src/services/contextoAgendamento.js');
  const executar = async (controller, req) => {
    let resultado;
    await controller(req, { json: valor => { resultado = valor; }, status: () => { throw new Error('Resposta inesperada'); } }, erro => { throw erro; });
    return resultado;
  };
  const { barbearias } = await executar(catalogo, {});
  let profissionaisVerificados = 0;
  for (const unidade of barbearias) {
    const profissionais = await executar(profissionaisDaUnidade, { params: { barbearia: String(unidade._id) } });
    assert.equal(profissionais.length, await Barbeiro.countDocuments({ barbearia: unidade._id, ativo: true }));
    for (const profissional of profissionais) {
      assert.equal(String(profissional.barbearia), String(unidade._id));
      assert.deepEqual(Object.keys(profissional).sort(), ['_id', 'barbearia', 'especialidades', 'nome']);
      const contexto = await contextoAgendamento({ barbearia: String(unidade._id), barbeiro: String(profissional._id), usuario: { perfil: 'cliente' } });
      assert.equal(String(contexto.barbearia), String(unidade._id));
      profissionaisVerificados++;
    }
  }
  const antigo = await Agendamento.findOne({ barbearia: null }).select('_id barbeiro barbearia dataHora status');
  if (antigo) assert.equal(antigo.barbearia, null);
  console.log(JSON.stringify({ mongo: 'conectado', modo: 'somente leitura', unidadesAtivas: barbearias.length, profissionaisVerificados, contexto: 'aprovado', documentoAntigo: antigo ? 'legível sem unidade' : 'não encontrado (coberto em teste isolado)' }));
} catch (erro) {
  console.log(JSON.stringify({ mongo: 'verificação não concluída', tipo: erro?.name || 'Erro', semGravacoes: true }));
  process.exitCode = 1;
} finally { await mongoose.disconnect(); }
