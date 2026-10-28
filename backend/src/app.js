import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import servicoRoutes from './routes/servicoRoutes.js';
import clienteRoutes from './routes/clienteRoutes.js';
import barbeiroRoutes from './routes/barbeiroRoutes.js';
import agendamentoRoutes from './routes/agendamentoRoutes.js';
import { rotaNaoEncontrada, tratarErros } from './middlewares/errorHandler.js';
import authRoutes from './routes/authRoutes.js';
import { autenticar, permitir } from './middlewares/autenticacao.js';
import portalRoutes from './routes/portalRoutes.js';
import barbeariaRoutes from './routes/barbeariaRoutes.js';
import fidelidadeRoutes from './routes/fidelidadeRoutes.js';
import assinaturaRoutes from './routes/assinaturaRoutes.js';
import dashboardRoutes from './routes/dashboardRoutes.js';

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
    callback(Object.assign(new Error('Origem não permitida.'), { codigoPublico: 'cors' }));
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']
}));
app.use(express.json({ limit: '20kb', inflate: false }));

app.get('/api/health', (req, res) => res.status(200).json({ status: 'ok' }));
app.use('/api/auth', authRoutes);
app.use('/api', autenticar);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/portal', portalRoutes);
app.use('/api/fidelidade', fidelidadeRoutes);
app.use('/api/assinaturas', assinaturaRoutes);
app.use('/api/barbearias', barbeariaRoutes);
app.use('/api/servicos', permitir('admin','recepcao'), servicoRoutes);
app.use('/api/clientes', permitir('admin','recepcao'), clienteRoutes);
app.use('/api/barbeiros', permitir('admin','recepcao'), barbeiroRoutes);
app.use('/api/agendamentos', permitir('admin','recepcao'), agendamentoRoutes);
app.use(rotaNaoEncontrada);
app.use(tratarErros);

export default app;
