import { Servico } from '../models/Servico.js';
import { Agendamento } from '../models/Agendamento.js';
import { Plano } from '../models/Plano.js';
import { comTravaAgenda } from '../services/travaAgenda.js';

const camposPermitidos = ['nome', 'descricao', 'preco', 'duracao', 'ativo'];

function validarEntrada(body, parcial = false) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return ['O corpo da requisição deve ser um objeto JSON.'];
  }

  const inesperados = Object.keys(body).filter((campo) => !camposPermitidos.includes(campo));
  const erros = inesperados.map((campo) => `O campo '${campo}' não é permitido.`);

  if (!parcial || 'nome' in body) {
    if (typeof body.nome !== 'string' || !body.nome.trim()) erros.push('O nome é obrigatório.');
    else if (body.nome.trim().length > 100) erros.push('O nome deve ter no máximo 100 caracteres.');
  }
  if ('descricao' in body && (typeof body.descricao !== 'string' || body.descricao.trim().length > 500)) {
    erros.push('A descrição deve ser um texto de até 500 caracteres.');
  }
  if (!parcial || 'preco' in body) {
    if (typeof body.preco !== 'number' || !Number.isFinite(body.preco) || body.preco <= 0 || body.preco > 1000000) {
      erros.push('O preço deve ser maior que zero e até 1.000.000.');
    }
  }
  if (!parcial || 'duracao' in body) {
    if (!Number.isInteger(body.duracao) || body.duracao <= 0 || body.duracao > 1440) {
      erros.push('A duração deve ser um número inteiro entre 1 e 1440 minutos.');
    }
  }
  if ('ativo' in body && typeof body.ativo !== 'boolean') erros.push('O campo ativo deve ser booleano.');

  return erros;
}

function normalizar(body) {
  const dados = {};
  for (const campo of camposPermitidos) {
    if (campo in body) dados[campo] = typeof body[campo] === 'string' ? body[campo].trim() : body[campo];
  }
  return dados;
}

export async function listar(req, res, next) {
  try {
    const servicos = await Servico.find().sort({ createdAt: -1 });
    res.status(200).json(servicos);
  } catch (erro) { next(erro); }
}

export async function buscarPorId(req, res, next) {
  try {
    const servico = await Servico.findById(req.params.id);
    if (!servico) return res.status(404).json({ mensagem: 'Serviço não encontrado.' });
    res.status(200).json(servico);
  } catch (erro) { next(erro); }
}

export async function criar(req, res, next) {
  try {
    const erros = validarEntrada(req.body);
    if (erros.length) return res.status(400).json({ mensagem: 'Dados inválidos.', erros });
    const servico = await Servico.create(normalizar(req.body));
    res.status(201).json(servico);
  } catch (erro) { next(erro); }
}

export async function atualizar(req, res, next) {
  try {
    const erros = validarEntrada(req.body, true);
    if (!Object.keys(req.body ?? {}).length) erros.push('Informe ao menos um campo para atualizar.');
    if (erros.length) return res.status(400).json({ mensagem: 'Dados inválidos.', erros });
    const servico = await Servico.findByIdAndUpdate(req.params.id, normalizar(req.body), {
      returnDocument: 'after',
      runValidators: true
    });
    if (!servico) return res.status(404).json({ mensagem: 'Serviço não encontrado.' });
    res.status(200).json(servico);
  } catch (erro) { next(erro); }
}

export async function excluir(req, res, next) {
  try { return await comTravaAgenda(async () => {
    if (await Agendamento.exists({ servico: req.params.id }) || await Plano.exists({ 'beneficios.servico': req.params.id })) {
      return res.status(409).json({ mensagem: 'Serviço com histórico não pode ser excluído. Desative-o.' });
    }
    const servico = await Servico.findByIdAndDelete(req.params.id);
    if (!servico) return res.status(404).json({ mensagem: 'Serviço não encontrado.' });
    res.status(200).json({ mensagem: 'Serviço excluído com sucesso.' }); });
  } catch (erro) { next(erro); }
}
