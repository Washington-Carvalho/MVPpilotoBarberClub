import mongoose from 'mongoose';
import { Agendamento } from '../models/Agendamento.js';
import { Cliente } from '../models/Cliente.js';
import { Barbeiro } from '../models/Barbeiro.js';
import { Servico } from '../models/Servico.js';

const campos = ['cliente', 'barbeiro', 'servico', 'dataHora', 'status', 'observacoes'];
const statusValidos = ['agendado', 'confirmado', 'concluido', 'cancelado'];
const popular = [{ path: 'cliente', select: 'nome telefone' }, { path: 'barbeiro', select: 'nome' }, { path: 'servico', select: 'nome preco duracao' }];

async function validar(body, parcial = false) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return ['O corpo deve ser um objeto JSON.'];
  const erros = Object.keys(body).filter((c) => !campos.includes(c)).map((c) => `O campo '${c}' não é permitido.`);
  for (const campo of ['cliente', 'barbeiro', 'servico']) {
    if (!parcial || campo in body) if (!mongoose.isObjectIdOrHexString(body[campo])) erros.push(`O campo ${campo} deve conter um ID válido.`);
  }
  if (!parcial || 'dataHora' in body) if (!body.dataHora || Number.isNaN(Date.parse(body.dataHora))) erros.push('Informe uma data e hora válidas.');
  if ('status' in body && !statusValidos.includes(body.status)) erros.push('Status inválido.');
  if ('observacoes' in body && (typeof body.observacoes !== 'string' || body.observacoes.trim().length > 500)) erros.push('As observações devem ter até 500 caracteres.');
  if (!erros.length) {
    const verificacoes = [];
    if ('cliente' in body) verificacoes.push(Cliente.exists({ _id: body.cliente }).then((x) => { if (!x) erros.push('Cliente não encontrado.'); }));
    if ('barbeiro' in body) verificacoes.push(Barbeiro.exists({ _id: body.barbeiro }).then((x) => { if (!x) erros.push('Barbeiro não encontrado.'); }));
    if ('servico' in body) verificacoes.push(Servico.exists({ _id: body.servico }).then((x) => { if (!x) erros.push('Serviço não encontrado.'); }));
    await Promise.all(verificacoes);
  }
  return erros;
}
function dados(body) { return Object.fromEntries(campos.filter((c) => c in body).map((c) => [c, typeof body[c] === 'string' ? body[c].trim() : body[c]])); }
async function validarConflito(body, idIgnorado = null) {
  const atual = idIgnorado ? await Agendamento.findById(idIgnorado) : null;
  const barbeiro = body.barbeiro ?? atual?.barbeiro;
  const servicoId = body.servico ?? atual?.servico;
  const dataHora = body.dataHora ?? atual?.dataHora;
  const status = body.status ?? atual?.status ?? 'agendado';
  if (!barbeiro || !servicoId || !dataHora || status === 'cancelado') return null;
  const servico = await Servico.findById(servicoId).select('duracao');
  if (!servico) return null;
  const inicio = new Date(dataHora).getTime();
  const fim = inicio + servico.duracao * 60000;
  const filtro = { barbeiro, status: { $ne: 'cancelado' } };
  if (idIgnorado) filtro._id = { $ne: idIgnorado };
  const existentes = await Agendamento.find(filtro).populate({ path: 'servico', select: 'duracao' });
  const conflito = existentes.some((item) => {
    const outroInicio = new Date(item.dataHora).getTime();
    const outroFim = outroInicio + (item.servico?.duracao ?? 0) * 60000;
    return inicio < outroFim && fim > outroInicio;
  });
  return conflito ? 'O barbeiro já possui um atendimento nesse intervalo.' : null;
}
export async function listar(req, res, next) { try { res.status(200).json(await Agendamento.find().populate(popular).sort({ dataHora: 1 })); } catch (e) { next(e); } }
export async function buscarPorId(req, res, next) { try { const item = await Agendamento.findById(req.params.id).populate(popular); if (!item) return res.status(404).json({ mensagem: 'Agendamento não encontrado.' }); res.status(200).json(item); } catch (e) { next(e); } }
export async function criar(req, res, next) { try { const erros = await validar(req.body); if (!erros.length) { const conflito = await validarConflito(req.body); if (conflito) erros.push(conflito); } if (erros.length) return res.status(400).json({ mensagem: 'Dados inválidos.', erros }); const item = await Agendamento.create(dados(req.body)); res.status(201).json(await item.populate(popular)); } catch (e) { next(e); } }
export async function atualizar(req, res, next) { try { const erros = await validar(req.body, true); if (!Object.keys(req.body ?? {}).length) erros.push('Informe ao menos um campo.'); if (!erros.length) { const conflito = await validarConflito(req.body, req.params.id); if (conflito) erros.push(conflito); } if (erros.length) return res.status(400).json({ mensagem: 'Dados inválidos.', erros }); const item = await Agendamento.findByIdAndUpdate(req.params.id, dados(req.body), { returnDocument: 'after', runValidators: true }).populate(popular); if (!item) return res.status(404).json({ mensagem: 'Agendamento não encontrado.' }); res.status(200).json(item); } catch (e) { next(e); } }
export async function excluir(req, res, next) { try { const item = await Agendamento.findByIdAndDelete(req.params.id); if (!item) return res.status(404).json({ mensagem: 'Agendamento não encontrado.' }); res.status(200).json({ mensagem: 'Agendamento excluído com sucesso.' }); } catch (e) { next(e); } }
