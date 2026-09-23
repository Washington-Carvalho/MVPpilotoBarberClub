import mongoose from 'mongoose';
import { Agendamento } from '../models/Agendamento.js';
import { Cliente } from '../models/Cliente.js';
import { Servico } from '../models/Servico.js';
import { contextoAgendamento, validarIdContexto } from '../services/contextoAgendamento.js';
import { liberarIntervalo, reservarIntervalo, validarDisponibilidade } from '../services/disponibilidadeAgenda.js';

const popular = [
  { path: 'cliente', select: 'nome telefone' }, { path: 'barbeiro', select: 'nome especialidades' },
  { path: 'servico', select: 'nome preco duracao' }, { path: 'barbearia', select: 'nome endereco numero bairro cidade estado' }
];

function responderErro(erro, res, next) {
  if (erro.contextoAgendamento) return res.status(erro.status).json({ mensagem: erro.message });
  next(erro);
}

export async function horarios(req, res, next) {
  try {
    const { barbearia, barbeiro, servico, data } = req.query;
    validarIdContexto(servico, 'o serviço');
    if (typeof data !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data)) return res.status(400).json({ mensagem: 'Informe uma data válida.' });
    const contexto = await contextoAgendamento({ barbearia, barbeiro, usuario: req.usuario });
    const s = await Servico.findOne({ _id: servico, ativo: true });
    if (!s) return res.status(400).json({ mensagem: 'Serviço não encontrado ou inativo.' });
    // Mantém a regra de horários existente. Expediente/timezone serão unificados na etapa 5.
    const inicioDia = new Date(`${data}T00:00:00`), fimDia = new Date(`${data}T23:59:59`);
    if (Number.isNaN(inicioDia.getTime())) return res.status(400).json({ mensagem: 'Informe uma data válida.' });
    const ocupados = await Agendamento.find({ barbeiro: contexto.barbeiro, dataHora: { $gte: inicioDia, $lte: fimDia }, status: { $ne: 'cancelado' } }).populate('servico', 'duracao');
    const lista = [];
    for (let min = 9 * 60; min + s.duracao <= 18 * 60; min += 30) {
      const inicio = new Date(`${data}T00:00:00`);
      inicio.setMinutes(min);
      const fim = inicio.getTime() + s.duracao * 60000;
      if (inicio.getTime() < Date.now() + 3600000) continue;
      if (!ocupados.some(x => inicio.getTime() < new Date(x.dataHora).getTime() + (x.servico?.duracao || 0) * 60000 && fim > new Date(x.dataHora).getTime())) lista.push(inicio.toISOString());
    }
    res.json(lista);
  } catch (erro) { responderErro(erro, res, next); }
}

export async function agendar(req, res, next) {
  try {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(c => !['barbearia', 'barbeiro', 'servico', 'dataHora', 'observacoes'].includes(c))) {
      return res.status(400).json({ mensagem: 'Envie somente os campos permitidos do agendamento.' });
    }
    const { barbearia, barbeiro, servico, dataHora, observacoes = '' } = body;
    validarIdContexto(servico, 'o serviço');
    if (typeof dataHora !== 'string' || !dataHora.trim() || Number.isNaN(Date.parse(dataHora)) || typeof observacoes !== 'string' || observacoes.trim().length > 500) {
      return res.status(400).json({ mensagem: 'Data ou observações inválidas.' });
    }
    const cliente = await Cliente.findOne({ email: req.usuario.email, ativo: true });
    if (!cliente) return res.status(404).json({ mensagem: 'Perfil de cliente não encontrado.' });
    const contexto = await contextoAgendamento({ barbearia, barbeiro, usuario: req.usuario });
    const s = await Servico.findOne({ _id: servico, ativo: true });
    if (!s) return res.status(400).json({ mensagem: 'Serviço não encontrado ou inativo.' });
    const disponibilidade = await validarDisponibilidade({ barbeiro: contexto.barbeiro, servico, dataHora });
    if (disponibilidade.erro) return res.status(409).json({ mensagem: disponibilidade.erro });
    const id = new mongoose.Types.ObjectId();
    await reservarIntervalo({ agendamento: id, barbeiro: contexto.barbeiro, dataHora, duracao: s.duracao });
    try {
      const item = await Agendamento.create({ _id: id, cliente: cliente._id, ...contexto, servico, dataHora: new Date(dataHora), status: 'agendado', observacoes: observacoes.trim(), historico: [{ status: 'agendado', autor: req.usuario.email }] });
      res.status(201).json(await item.populate(popular));
    } catch (erro) { await liberarIntervalo(id); throw erro; }
  } catch (erro) { responderErro(erro, res, next); }
}
