import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { once } from 'node:events';
import mongoose from 'mongoose';

// Não aceita URI externa e não carrega .env. Cada execução possui processo e banco próprios.
export async function mongoIsolado(t) {
  const diretorio = await mkdtemp(join(tmpdir(), 'barberclub-fidelidade-'));
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const porta = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  const binario = process.env.MONGOD_TEST_BINARY || (process.platform === 'win32' ? 'C:/Program Files/MongoDB/Server/8.3/bin/mongod.exe' : 'mongod');
  const processo = spawn(binario, ['--bind_ip', '127.0.0.1', '--port', String(porta), '--dbpath', diretorio, '--logpath', join(diretorio, 'mongo.log'), '--quiet'], { windowsHide: true, stdio: 'ignore' });
  let falha;
  processo.on('error', erro => { falha = erro; });
  t.after(async () => {
    await mongoose.disconnect();
    if (processo.pid && processo.exitCode === null) {
      const encerrado = once(processo, 'exit'); processo.kill(); await encerrado;
    }
    await rm(diretorio, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });
  for (let tentativa = 0; tentativa < 30; tentativa++) {
    if (falha) throw new Error('Instale mongod ou configure MONGOD_TEST_BINARY para executar a integração isolada.', { cause: falha });
    try {
      const uri = `mongodb://127.0.0.1:${porta}/fidelidade_test`;
      await mongoose.connect(uri, { serverSelectionTimeoutMS: 500 });
      return { uri };
    }
    catch (erro) { if (tentativa === 29) throw erro; }
  }
}
