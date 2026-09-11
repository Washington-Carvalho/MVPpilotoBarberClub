import { Router } from 'express';
import { atualizar, buscarPorId, criar, excluir, listar } from '../controllers/agendamentoController.js';
import { validarObjectId } from '../middlewares/validarObjectId.js';
const router = Router();
router.route('/').get(listar).post(criar);
router.route('/:id').all(validarObjectId).get(buscarPorId).put(atualizar).delete(excluir);
export default router;
