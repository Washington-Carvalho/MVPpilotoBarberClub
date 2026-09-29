import { Cliente } from '../models/Cliente.js';
import { Agendamento } from '../models/Agendamento.js';
import { erroContexto } from '../services/contextoAgendamento.js';
import { popularAgenda } from '../services/operacoesAgenda.js';
import { paginacao } from '../services/paginacao.js';

export async function historicoCliente(req, res, next) {
  try {
    const { pagina, limite } = paginacao(req.query);
    const cliente = await Cliente.findOne({ email: req.usuario.email, ativo: true });
    if (!cliente) throw erroContexto(404, 'Perfil de cliente não encontrado.');
    const itens = await Agendamento.find({ cliente: cliente._id, $or: [{ status: { $in: ['concluido', 'cancelado'] } }, { dataHora: { $lt: new Date() } }] })
      .select('barbearia barbeiro servico dataHora status duracaoMinutos precoRegistrado timezone createdAt updatedAt')
      .populate(popularAgenda.filter(p => p.path !== 'cliente')).sort({ dataHora: -1, _id: -1 }).skip((pagina - 1) * limite).limit(limite + 1);
    res.json({ itens: itens.slice(0, limite), pagina, limite, temProxima: itens.length > limite });
  } catch (erro) { next(erro); }
}
