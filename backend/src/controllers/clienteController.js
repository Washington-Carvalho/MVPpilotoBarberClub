import { Cliente } from '../models/Cliente.js';

const campos = ['nome', 'telefone', 'email', 'observacoes', 'ativo'];
const emailValido = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validar(body, parcial = false) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return ['O corpo deve ser um objeto JSON.'];
  const erros = Object.keys(body).filter((c) => !campos.includes(c)).map((c) => `O campo '${c}' não é permitido.`);
  if (!parcial || 'nome' in body) if (typeof body.nome !== 'string' || !body.nome.trim() || body.nome.trim().length > 100) erros.push('Informe um nome de até 100 caracteres.');
  if (!parcial || 'telefone' in body) if (typeof body.telefone !== 'string' || !body.telefone.trim() || body.telefone.trim().length > 20) erros.push('Informe um telefone de até 20 caracteres.');
  if ('email' in body && (typeof body.email !== 'string' || (body.email.trim() && !emailValido.test(body.email.trim())) || body.email.trim().length > 150)) erros.push('Informe um e-mail válido de até 150 caracteres.');
  if ('observacoes' in body && (typeof body.observacoes !== 'string' || body.observacoes.trim().length > 500)) erros.push('As observações devem ter até 500 caracteres.');
  if ('ativo' in body && typeof body.ativo !== 'boolean') erros.push('O campo ativo deve ser booleano.');
  return erros;
}
function dados(body) { return Object.fromEntries(campos.filter((c) => c in body).map((c) => [c, typeof body[c] === 'string' ? body[c].trim() : body[c]])); }
export async function listar(req, res, next) { try { res.status(200).json(await Cliente.find().sort({ nome: 1 })); } catch (e) { next(e); } }
export async function buscarPorId(req, res, next) { try { const item = await Cliente.findById(req.params.id); if (!item) return res.status(404).json({ mensagem: 'Cliente não encontrado.' }); res.status(200).json(item); } catch (e) { next(e); } }
export async function criar(req, res, next) { try { const erros = validar(req.body); if (erros.length) return res.status(400).json({ mensagem: 'Dados inválidos.', erros }); res.status(201).json(await Cliente.create(dados(req.body))); } catch (e) { next(e); } }
export async function atualizar(req, res, next) { try { const erros = validar(req.body, true); if (!Object.keys(req.body ?? {}).length) erros.push('Informe ao menos um campo.'); if (erros.length) return res.status(400).json({ mensagem: 'Dados inválidos.', erros }); const item = await Cliente.findByIdAndUpdate(req.params.id, dados(req.body), { returnDocument: 'after', runValidators: true }); if (!item) return res.status(404).json({ mensagem: 'Cliente não encontrado.' }); res.status(200).json(item); } catch (e) { next(e); } }
export async function excluir(req, res, next) { try { const item = await Cliente.findByIdAndDelete(req.params.id); if (!item) return res.status(404).json({ mensagem: 'Cliente não encontrado.' }); res.status(200).json({ mensagem: 'Cliente excluído com sucesso.' }); } catch (e) { next(e); } }
