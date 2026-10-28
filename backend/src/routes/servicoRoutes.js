import { Router } from 'express';
import { atualizar, buscarPorId, criar, excluir, listar } from '../controllers/servicoController.js';
import { validarObjectId } from '../middlewares/validarObjectId.js';

import { administrarCatalogo } from '../services/escopoAdministrativo.js';
const router = Router();

router.route('/').get(listar).post(administrarCatalogo, criar);
router.route('/:id').all(validarObjectId).get(buscarPorId).put(administrarCatalogo, atualizar).delete(administrarCatalogo, excluir);

export default router;
