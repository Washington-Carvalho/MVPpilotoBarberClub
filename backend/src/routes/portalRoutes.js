import {
  areaCliente,
  atualizarCliente,
} from "../controllers/clientePortalController.js";
import { catalogo, profissionaisDaUnidade } from "../controllers/catalogoController.js";
import { Router } from "express";
import { permitir } from "../middlewares/autenticacao.js";
import {
  areaBarbeiro,
  cancelarCliente,
  favorito,
  statusBarbeiro,
} from "../controllers/portalController.js";
import { agendar, horarios, remarcar, detalheAgendamento } from '../controllers/agendamentoPortalController.js';
import { historicoCliente } from '../controllers/historicoClienteController.js';
const r = Router();
r.get("/catalogo", permitir("cliente"), catalogo);
r.get("/catalogo/:barbearia/barbeiros", permitir("cliente"), profissionaisDaUnidade);
r.get("/cliente", permitir("cliente"), areaCliente);
r.get('/cliente/historico', permitir('cliente'), historicoCliente);
r.put("/cliente/perfil", permitir("cliente"), atualizarCliente);
r.post("/cliente/favorito", permitir("cliente"), favorito);
r.get("/cliente/horarios", permitir("cliente"), horarios);
r.post("/cliente/agendamentos", permitir("cliente"), agendar);
r.get('/cliente/agendamentos/:id', permitir('cliente'), detalheAgendamento);
r.put('/cliente/agendamentos/:id/remarcar', permitir('cliente'), remarcar);
r.patch(
  "/cliente/agendamentos/:id/cancelar",
  permitir("cliente"),
  cancelarCliente,
);
r.get("/barbeiro", permitir("barbeiro"), areaBarbeiro);
r.patch(
  "/barbeiro/agendamentos/:id/status",
  permitir("barbeiro"),
  statusBarbeiro,
);
export default r;
