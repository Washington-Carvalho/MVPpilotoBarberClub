import { mudarStatus } from '../services/operacoesAgenda.js';
import { erroContexto } from '../services/contextoAgendamento.js';
import { Agendamento } from '../models/Agendamento.js';
import { Barbeiro } from '../models/Barbeiro.js';
import { Cliente } from '../models/Cliente.js';
const popular=[{path:'cliente',select:'nome telefone'},{path:'barbeiro',select:'nome especialidades'},{path:'servico',select:'nome preco duracao'}];
async function clienteDaSessao(req){return Cliente.findOne({email:req.usuario.email,ativo:true});}async function barbeiroDaSessao(req){return Barbeiro.findOne({email:req.usuario.email,ativo:true});}
export async function favorito(req,res,next){try{const cliente=await clienteDaSessao(req);cliente.favorita=!cliente.favorita;await cliente.save();res.json({favorita:cliente.favorita});}catch(e){next(e);}}
export async function cancelarCliente(req,res,next){try{const cliente=await clienteDaSessao(req);if(!cliente)throw erroContexto(404,'Perfil não encontrado.');await mudarStatus({usuario:req.usuario,cliente:cliente._id,id:req.params.id,status:'cancelado'});res.json({mensagem:'Agendamento cancelado.'});}catch(e){next(e);}}
export async function areaBarbeiro(req,res,next){try{const barbeiro=await barbeiroDaSessao(req);if(!barbeiro)return res.status(404).json({mensagem:'Perfil profissional não encontrado.'});const itens=await Agendamento.find({barbeiro:barbeiro._id}).populate(popular).sort({dataHora:1});res.json({barbeiro,agendamentos:itens});}catch(e){next(e);}}
export async function statusBarbeiro(req,res,next){try{if(!['confirmado','concluido','cancelado'].includes(req.body?.status))throw erroContexto(400,'Status inválido.');const item=await mudarStatus({usuario:req.usuario,id:req.params.id,status:req.body.status});res.json(await item.populate(popular));}catch(e){next(e);}}
