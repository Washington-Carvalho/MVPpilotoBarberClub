import { Router } from 'express';
import { permitir } from '../middlewares/autenticacao.js';
import * as c from '../controllers/fidelidadeController.js';

const r = Router();
r.use(permitir('cliente', 'barbeiro', 'admin'));
r.get('/unidades', c.unidades);
r.get('/:unidade/minha', permitir('cliente'), c.minha);
r.get('/:unidade/programa', permitir('admin', 'barbeiro'), c.programa);
r.put('/:unidade/programa', permitir('admin'), c.salvarPrograma);
r.get('/:unidade/participantes', permitir('admin', 'barbeiro'), c.participantes);
r.get('/:unidade/movimentos', permitir('admin', 'barbeiro'), c.movimentos);
r.post('/:unidade/resgates', permitir('admin', 'barbeiro'), c.resgatar);
r.post('/:unidade/ajustes', permitir('admin'), c.ajustar);
r.post('/:unidade/recuperar', permitir('admin'), c.recuperar);
export default r;
