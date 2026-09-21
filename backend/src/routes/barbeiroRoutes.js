import { Router } from 'express';
import { atualizar, buscarPorId, criar, excluir, listar, listarBarbearias } from '../controllers/barbeiroController.js';
import { validarObjectId } from '../middlewares/validarObjectId.js';
const router = Router();
router.route('/').get(listar).post(criar);
router.get('/barbearias',listarBarbearias);
router.route('/:id').all(validarObjectId).get(buscarPorId).put(atualizar).delete(excluir);
export default router;
