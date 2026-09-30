import { mudarStatus } from '../services/operacoesAgenda.js';
import { erroContexto } from '../services/contextoAgendamento.js';
import { Cliente } from '../models/Cliente.js';
async function clienteDaSessao(req){return Cliente.findOne({email:req.usuario.email,ativo:true});}
export async function favorito(req,res,next){try{const cliente=await clienteDaSessao(req);cliente.favorita=!cliente.favorita;await cliente.save();res.json({favorita:cliente.favorita});}catch(e){next(e);}}
export async function cancelarCliente(req,res,next){try{const cliente=await clienteDaSessao(req);if(!cliente)throw erroContexto(404,'Perfil não encontrado.');await mudarStatus({usuario:req.usuario,cliente:cliente._id,id:req.params.id,status:'cancelado'});res.json({mensagem:'Agendamento cancelado.'});}catch(e){next(e);}}
