import express from 'express';
import { readFile } from 'node:fs/promises';
import { resolve, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mongoIsolado } from '../support/mongoIsolado.js';
import { configurarAcessoDemo, dadosDemonstracao } from '../support/dadosDemonstracao.js';

const porta = Number(process.env.DEMO_PORT || 4321);
if (!Number.isInteger(porta) || porta < 1024 || porta > 65535) throw new Error('DEMO_PORT inválida.');
configurarAcessoDemo(process.env.DEMO_PASSWORD);
delete process.env.DEMO_PASSWORD;
const origem = `http://127.0.0.1:${porta}`;
process.env.FRONTEND_URL = origem;
const limpezas = [];
let server;
let encerrando = false;
async function encerrar(codigo = 0) {
  if (encerrando) return; encerrando = true;
  if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
  for (const limpar of limpezas.reverse()) await limpar();
  process.exit(codigo);
}
process.on('SIGINT', () => encerrar()); process.on('SIGTERM', () => encerrar());
try {
  const dist = resolve(dirname(fileURLToPath(import.meta.url)), '../../frontend/dist/BarberclubDesenvolvimento/browser');
  const index = await readFile(resolve(dist, 'index.html'), 'utf8');
  await mongoIsolado({ after: fn => limpezas.push(fn) });
  await dadosDemonstracao({ comAssinaturas: true });
  const { default: api } = await import('../src/app.js');
  const app = express(); let modo = 'normal';
  app.get('/_demo', (req, res) => {
    modo = ['normal', 'erro', 'lento'].includes(req.query.modo) ? req.query.modo : 'normal';
    res.type('html').send(`<h1>BarberClub — banco descartável</h1><p>Modo: ${modo}</p><p>Contas: admin, barbeiro, cliente e recepcao @demo.example.test. Use a senha definida ao iniciar.</p><a href="/login">Abrir login</a><p><a href="/_demo?modo=normal">Normal</a> · <a href="/_demo?modo=lento">Loading</a> · <a href="/_demo?modo=erro">Erro controlado</a></p>`);
  });
  app.use((req, res, next) => {
    if (!req.path.startsWith('/api')) return next();
    if (req.method === 'GET' && modo === 'erro') return res.status(503).json({ mensagem: 'Falha simulada da demonstração.' });
    if (req.method === 'GET' && modo === 'lento') return setTimeout(() => api(req, res, next), 2500);
    return api(req, res, next);
  });
  app.use(async (req, res, next) => {
    if (!req.path.endsWith('.js')) return next();
    const arquivo = resolve(dist, '.' + req.path);
    if (!arquivo.startsWith(dist + sep)) return res.sendStatus(403);
    try { res.type('application/javascript').send((await readFile(arquivo, 'utf8')).replaceAll('http://localhost:3000', origem)); }
    catch { res.sendStatus(404); }
  });
  app.use(express.static(dist));
  app.get('/{*path}', (_req, res) => res.type('html').send(index));
  server = app.listen(porta, '127.0.0.1', () => console.log(`Demonstração isolada: ${origem}/_demo — Ctrl+C encerra e remove somente seus dados temporários.`));
  server.on('error', () => { console.error('Não foi possível abrir a porta da demonstração.'); encerrar(1); });
} catch {
  console.error('Não foi possível preparar a demonstração. Confira build, mongod e configuração de acesso.');
  await encerrar(1);
}
