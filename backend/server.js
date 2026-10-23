import 'dotenv/config';
import app from './src/app.js';
import { conectarBanco } from './src/config/database.js';
import { inicializarFidelidade } from './src/services/inicializarFidelidade.js';
import { inicializarAssinaturas } from './src/services/inicializarAssinaturas.js';

const porta = Number(process.env.PORT) || 3000;

async function iniciarServidor() {
  try {
    await conectarBanco();
    await inicializarFidelidade();
    await inicializarAssinaturas();
    app.listen(porta, () => {
      console.log(`API disponível em http://localhost:${porta}`);
    });
  } catch (erro) {
    console.error('Não foi possível iniciar a API:', erro.message);
    process.exit(1);
  }
}

iniciarServidor();
