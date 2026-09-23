import crypto from 'node:crypto';
import { Cliente } from '../models/Cliente.js';
import { profissionalDaSessao } from '../services/autorizacaoUnidade.js';
const segredo=process.env.AUTH_SECRET||'barberclub-dev-secret-change-me';
const usuarios=[
 {email:process.env.ADMIN_EMAIL||'admin@barberclub.com',senha:process.env.ADMIN_PASSWORD||'admin123',nome:'Administrador',perfil:'admin'},
 {email:process.env.RECEPCAO_EMAIL||'recepcao@barberclub.com',senha:process.env.RECEPCAO_PASSWORD||'recepcao123',nome:'Recepção',perfil:'recepcao'},
 {email:process.env.BARBEIRO_EMAIL||'barbeiro@barberclub.com',senha:process.env.BARBEIRO_PASSWORD||'barbeiro123',nome:'Barbeiro',perfil:'barbeiro'},
 {email:process.env.CLIENTE_EMAIL||'cliente@barberclub.com',senha:process.env.CLIENTE_PASSWORD||'cliente123',nome:'Cliente',perfil:'cliente'}
];
function assinar(valor){return crypto.createHmac('sha256',segredo).update(valor).digest('base64url');}
export async function login(req,res,next){try{const email=String(req.body?.email||'').toLowerCase().trim(),senha=String(req.body?.senha||'');const u=usuarios.find(x=>x.email===email&&x.senha===senha);if(!u)return res.status(401).json({mensagem:'E-mail ou senha incorretos.'});if(u.perfil==='cliente')await Cliente.findOneAndUpdate({email},{$setOnInsert:{nome:u.nome,telefone:process.env.CLIENTE_PHONE||'(00) 00000-0000',email,ativo:true}},{upsert:true});if(u.perfil==='barbeiro'&&!await profissionalDaSessao(u))return res.status(403).json({mensagem:'Seu perfil profissional precisa estar vinculado a uma barbearia ativa. Procure o gestor.'});const payload=Buffer.from(JSON.stringify({nome:u.nome,email:u.email,perfil:u.perfil,exp:Date.now()+28800000})).toString('base64url');res.json({token:`${payload}.${assinar(payload)}`,usuario:{nome:u.nome,email:u.email,perfil:u.perfil}});}catch(e){next(e);}}
export function autenticar(req,res,next){const token=req.headers.authorization?.replace(/^Bearer\s+/,'');if(!token)return res.status(401).json({mensagem:'Faça login para continuar.'});try{const [payload,assinatura]=token.split('.');if(!assinatura||assinatura!==assinar(payload))throw new Error();const usuario=JSON.parse(Buffer.from(payload,'base64url').toString());if(usuario.exp<Date.now())throw new Error();req.usuario=usuario;next();}catch{return res.status(401).json({mensagem:'Sua sessão expirou. Faça login novamente.'});}}
export function permitir(...perfis){return(req,res,next)=>perfis.includes(req.usuario?.perfil)?next():res.status(403).json({mensagem:'Seu perfil não possui permissão para esta ação.'});}
