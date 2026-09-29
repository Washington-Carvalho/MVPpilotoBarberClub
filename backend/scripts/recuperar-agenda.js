import 'dotenv/config';
import mongoose from 'mongoose';
import { TravaAgenda } from '../src/models/TravaAgenda.js';
import { recuperarAgenda } from '../src/services/recuperarAgenda.js';
import '../src/models/Servico.js';

// Por padrão, apenas inspeciona. Nunca imprime URI, credenciais ou dados pessoais.
mongoose.set('autoIndex', false);
mongoose.set('autoCreate', false);
try {
  if (!process.env.MONGODB_URI) throw new Error('Configure MONGODB_URI no ambiente de manutenção.');
  await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 5000 });
  const args = process.argv.slice(2);
  if (args.includes('--executar')) {
    const indice = args.indexOf('--operacao');
    const resultado = await recuperarAgenda({ operacao: indice >= 0 ? args[indice + 1] : undefined, confirmarEscritoresParados: args.includes('--confirmar-escritores-parados') });
    console.log(JSON.stringify({ recuperacao: 'concluída', ...resultado }));
  } else {
    const trava = await TravaAgenda.findById('agenda').lean();
    console.log(JSON.stringify({ modo: 'somente leitura', trava: trava ? { operacao: trava.operacao, iniciadaEm: trava.iniciadaEm } : null }));
  }
} catch (erro) {
  // Mensagens de drivers podem conter detalhes da conexão; não as reproduzir.
  console.error('Recuperação não concluída. Confira a configuração, a confirmação de parada, a operação vigente e possíveis conflitos/dados incompletos. Mantenha os escritores parados e inspecione a trava novamente.');
  process.exitCode = 1;
} finally { await mongoose.disconnect(); }
