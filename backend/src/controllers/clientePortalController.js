import { Cliente } from '../models/Cliente.js';
import { Agendamento } from '../models/Agendamento.js';
import { Servico } from '../models/Servico.js';
import { validarPerfil, perfilPublicoProprio } from '../services/perfilCliente.js';

const popular = [{ path: 'cliente', select: 'nome telefone' }, { path: 'barbeiro', select: 'nome especialidades' }, { path: 'servico', select: 'nome preco duracao' }, { path: 'barbearia', select: 'nome endereco numero bairro cidade estado' }];
const filtroSessao = req => ({ email: req.usuario.email, ativo: true });

export async function areaCliente(req, res, next) {
  try {
    const visao = req.query.visao ?? 'agenda';
    if (!['inicio', 'perfil', 'agenda', 'agendar'].includes(visao)) return res.status(400).json({ mensagem: 'Visão inválida.' });
    const cliente = await Cliente.findOne(filtroSessao(req)).select('+endereco');
    if (!cliente) return res.status(404).json({ mensagem: 'Perfil de cliente não encontrado.' });
    let consultaAgenda = Promise.resolve([]);
    if (visao === 'inicio') consultaAgenda = Agendamento.find({ cliente: cliente._id, status: { $in: ['agendado', 'confirmado'] }, dataHora: { $gte: new Date() } }).populate(popular).sort({ dataHora: 1 }).limit(1);
    if (visao === 'agenda') consultaAgenda = Agendamento.find({ cliente: cliente._id }).populate(popular).sort({ dataHora: -1 });
    const [agendamentos, servicos, barbeiros] = await Promise.all([
      consultaAgenda,
      visao === 'agendar' ? Servico.find({ ativo: true }) : [],
      [] // Profissionais são consultados por unidade no catálogo, nunca globalmente.
    ]);
    res.json({ cliente: perfilPublicoProprio(cliente), agendamentos, servicos, barbeiros,
      politicaCancelamento: 'Cancelamentos são permitidos até 2 horas antes do atendimento.' });
  } catch (erro) { next(erro); }
}

export async function atualizarCliente(req, res, next) {
  try {
    const { dados, erros } = validarPerfil(req.body);
    if (erros.length) return res.status(400).json({ mensagem: 'Dados inválidos.', erros });
    const cliente = await Cliente.findOneAndUpdate(filtroSessao(req), { $set: dados }, { returnDocument: 'after', runValidators: true }).select('+endereco');
    if (!cliente) return res.status(404).json({ mensagem: 'Perfil de cliente não encontrado.' });
    res.json(perfilPublicoProprio(cliente));
  } catch (erro) { next(erro); }
}
