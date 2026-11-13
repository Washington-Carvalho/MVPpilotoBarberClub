import { Router } from 'express';
import { login, registrar } from '../middlewares/autenticacao.js';

const router = Router();

// Rota para autenticar usuário existente -> POST /api/auth/login
router.post('/login', login);

// Rota para criar nova conta de cliente -> POST /api/auth/registrar
router.post('/registrar', registrar);

export default router;