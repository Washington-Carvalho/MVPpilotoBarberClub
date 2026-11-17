import { Router } from 'express';
import { listarBarbeariasPublicas, login, registrar } from '../middlewares/autenticacao.js';

const router = Router();

// Lista unidades ativas para o cadastro de barbeiro -> GET /api/auth/barbearias
router.get('/barbearias', listarBarbeariasPublicas);

// Rota para autenticar usuário existente -> POST /api/auth/login
router.post('/login', login);

// Rota para criar nova conta (cliente ou barbeiro) -> POST /api/auth/registrar
router.post('/registrar', registrar);

export default router;