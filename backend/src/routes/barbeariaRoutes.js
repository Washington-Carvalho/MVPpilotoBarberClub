import { Router } from 'express';
import { listar, atualizar } from '../controllers/barbeariaController.js';
import { permitir } from '../middlewares/autenticacao.js';
import { validarObjectId } from '../middlewares/validarObjectId.js';

const router = Router();
router.get('/', permitir('admin'), listar);
router.put('/:id', permitir('admin'), validarObjectId, atualizar);
export default router;
