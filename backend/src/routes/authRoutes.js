import {Router} from 'express';import {login} from '../middlewares/autenticacao.js';const router=Router();router.post('/login',login);export default router;
