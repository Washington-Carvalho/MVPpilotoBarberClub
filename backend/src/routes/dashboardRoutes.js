import { Router } from 'express';
import { permitir } from '../middlewares/autenticacao.js';
import { consultarDashboard } from '../services/dashboard.js';

const router = Router();
router.get('/', permitir('admin'), async (req, res, next) => {
  try { res.json(await consultarDashboard(req.usuario, req.query)); } catch (erro) { next(erro); }
});
export default router;
