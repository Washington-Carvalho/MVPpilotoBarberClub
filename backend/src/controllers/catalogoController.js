import { Barbearia } from '../models/Barbearia.js';
import { Barbeiro } from '../models/Barbeiro.js';
import { unidadeAtiva } from '../services/contextoAgendamento.js';

const campos = ['_id', 'nome', 'descricao', 'telefone', 'endereco', 'numero', 'complemento', 'bairro', 'cidade', 'estado', 'cep', 'latitude', 'longitude', 'horarioAbertura', 'horarioFechamento', 'diasFuncionamento', 'timezone'];

export async function catalogo(req, res, next) {
  try {
    const unidades = await Barbearia.find({ ativo: true }).select(campos.join(' ')).sort({ nome: 1, _id: 1 });
    const contagens = unidades.length ? await Barbeiro.aggregate([
      { $match: { barbearia: { $in: unidades.map(u => u._id) }, ativo: true } },
      { $group: { _id: '$barbearia', quantidade: { $sum: 1 } } }
    ]) : [];
    const mapa = new Map(contagens.map(c => [String(c._id), c.quantidade]));
    res.json({ barbearias: unidades.map(u => ({
      ...Object.fromEntries(campos.map(campo => [campo, u[campo]])),
      quantidadeBarbeiros: mapa.get(String(u._id)) ?? 0
    })) });
  } catch (erro) { next(erro); }
}

export async function profissionaisDaUnidade(req, res, next) {
  try {
    const unidade = await unidadeAtiva(req.params.barbearia);
    const profissionais = await Barbeiro.find({ barbearia: unidade._id, ativo: true })
      .select('_id nome especialidades barbearia').sort({ nome: 1, _id: 1 });
    res.json(profissionais.map(p => ({ _id: p._id, nome: p.nome, especialidades: p.especialidades, barbearia: p.barbearia })));
  } catch (erro) {
    if (erro.contextoAgendamento) return res.status(erro.status).json({ mensagem: erro.message });
    next(erro);
  }
}
