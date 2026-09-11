import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import servicoRoutes from './routes/servicoRoutes.js';
import clienteRoutes from './routes/clienteRoutes.js';
import barbeiroRoutes from './routes/barbeiroRoutes.js';
import agendamentoRoutes from './routes/agendamentoRoutes.js';
import { rotaNaoEncontrada, tratarErros } from './middlewares/errorHandler.js';
import authRoutes from './routes/authRoutes.js';
import { autenticar } from './middlewares/autenticacao.js';

const app = express();
const origensPermitidas = new Set([
  process.env.FRONTEND_URL || 'http://localhost:4200',
  'http://localhost:4200',
  'http://127.0.0.1:4200'
]);

app.disable('x-powered-by');
app.use(helmet());
app.use(cors({
  origin(origem, callback) {
    if (!origem || origensPermitidas.has(origem)) return callback(null, true);
    callback(new Error('Origem não permitida pelo CORS.'));
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE']
}));
app.use(express.json({ limit: '20kb' }));

app.get('/api/health', (req, res) => res.status(200).json({ status: 'ok' }));
app.use('/api/auth', authRoutes);
app.use('/api', autenticar);
app.use('/api/servicos', servicoRoutes);
app.use('/api/clientes', clienteRoutes);
app.use('/api/barbeiros', barbeiroRoutes);
app.use('/api/agendamentos', agendamentoRoutes);
app.use(rotaNaoEncontrada);
app.use(tratarErros);

export default app;
