import { Barbeiro } from '../models/Barbeiro.js';
import { Barbearia } from '../models/Barbearia.js';
import mongoose from 'mongoose';
import { filtroEquipe, filtroUnidades } from '../services/autorizacaoUnidade.js';

const campos = ['nome', 'telefone', 'especialidades', 'ativo', 'barbearia'];
function validar(body, parcial = false) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return ['O corpo deve ser um objeto JSON.'];
  const erros = Object.keys(body).filter((c) => !campos.includes(c)).map((c) => `O campo '${c}' não é permitido.`);
  if (!parcial || 'nome' in body) if (typeof body.nome !== 'string' || !body.nome.trim() || body.nome.trim().length > 100) erros.push('Informe um nome de até 100 caracteres.');
  if ('telefone' in body && (typeof body.telefone !== 'string' || body.telefone.trim().length > 20)) erros.push('O telefone deve ter até 20 caracteres.');
  if ('especialidades' in body && (typeof body.especialidades !== 'string' || body.especialidades.trim().length > 300)) erros.push('As especialidades devem ter até 300 caracteres.');
  if ('ativo' in body && typeof body.ativo !== 'boolean') erros.push('O campo ativo deve ser booleano.');
  if ((!parcial || 'barbearia' in body) && !mongoose.isObjectIdOrHexString(body.barbearia)) erros.push('Selecione uma barbearia válida.');
  return erros;
}
function dados(body) { return Object.fromEntries(campos.filter((c) => c in body).map((c) => [c, typeof body[c] === 'string' ? body[c].trim() : body[c]])); }
export async function listar(req, res, next) {
  try {
    const itens = await Barbeiro.find(await filtroEquipe(req.usuario)).populate('barbearia', 'nome adminEmail').sort({ nome: 1 });
    res.status(200).json(itens.map(item => {
      const dados = item.toObject ? item.toObject() : { ...item };
      const gestor = !!dados.email && dados.email === dados.barbearia?.adminEmail;
      return { ...dados, gestor, vinculoProprio: !!dados.email && dados.email === req.usuario.email,
        podeVincularGestor: req.usuario.perfil === 'admin' && dados.ativo && !dados.email,
        barbearia: dados.barbearia ? { _id: dados.barbearia._id, nome: dados.barbearia.nome } : null };
    }));
  } catch (erro) { next(erro); }
}
export async function listarBarbearias(req,res,next){try{res.json(await Barbearia.find({...filtroUnidades(req.usuario),ativo:true}).select('nome').sort({nome:1}));}catch(e){next(e);}}
export async function buscarPorId(req, res, next) { try { const item = await Barbeiro.findOne({...await filtroEquipe(req.usuario),_id:req.params.id}).populate('barbearia','nome'); if (!item) return res.status(404).json({ mensagem: 'Barbeiro não encontrado.' }); res.status(200).json(item); } catch (e) { next(e); } }
export async function criar(req, res, next) { try { const erros = validar(req.body); if(!erros.length&&!await Barbearia.exists({...filtroUnidades(req.usuario),_id:req.body.barbearia,ativo:true}))erros.push('Barbearia não encontrada ou inativa.'); if (erros.length) return res.status(400).json({ mensagem: 'Dados inválidos.', erros }); const item=await Barbeiro.create(dados(req.body));res.status(201).json(await item.populate('barbearia','nome')); } catch (e) { next(e); } }
export async function atualizar(req, res, next) { try { const erros = validar(req.body, true); if (!Object.keys(req.body ?? {}).length) erros.push('Informe ao menos um campo.'); if('barbearia'in(req.body||{})&&!erros.length&&!await Barbearia.exists({...filtroUnidades(req.usuario),_id:req.body.barbearia,ativo:true}))erros.push('Barbearia não encontrada ou inativa.'); if (erros.length) return res.status(400).json({ mensagem: 'Dados inválidos.', erros }); const item = await Barbeiro.findOneAndUpdate({...await filtroEquipe(req.usuario),_id:req.params.id}, dados(req.body), { returnDocument: 'after', runValidators: true }).populate('barbearia','nome'); if (!item) return res.status(404).json({ mensagem: 'Barbeiro não encontrado.' }); res.status(200).json(item); } catch (e) { next(e); } }
export async function excluir(req, res, next) { try { const item = await Barbeiro.findOneAndDelete({...await filtroEquipe(req.usuario),_id:req.params.id}); if (!item) return res.status(404).json({ mensagem: 'Barbeiro não encontrado.' }); res.status(200).json({ mensagem: 'Barbeiro excluído com sucesso.' }); } catch (e) { next(e); } }
