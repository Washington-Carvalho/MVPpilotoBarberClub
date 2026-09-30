import {
  areaCliente,
  atualizarCliente,
} from "../controllers/clientePortalController.js";
import { catalogo, profissionaisDaUnidade } from "../controllers/catalogoController.js";
import { Router } from "express";
import { permitir } from "../middlewares/autenticacao.js";
import {
  cancelarCliente,
  favorito,
} from "../controllers/portalController.js";
import { agendar, horarios, remarcar, detalheAgendamento } from '../controllers/agendamentoPortalController.js';
import { historicoCliente } from '../controllers/historicoClienteController.js';
import { agendaProfissional, statusProfissional, vinculoProfissional } from '../controllers/profissionalPortalController.js';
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
r.get('/profissional/vinculo', permitir('barbeiro', 'admin'), vinculoProfissional);
r.get("/barbeiro", permitir("barbeiro", "admin"), agendaProfissional);
r.patch(
  "/barbeiro/agendamentos/:id/status",
  permitir("barbeiro", "admin"),
  statusProfissional,
);
export default r;
