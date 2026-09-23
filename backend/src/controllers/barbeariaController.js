import { Barbearia } from '../models/Barbearia.js';
import { Barbeiro } from '../models/Barbeiro.js';
import { filtroUnidades } from '../services/autorizacaoUnidade.js';

const textos = {
  nome: 120, descricao: 500, telefone: 20, endereco: 200, numero: 20,
  complemento: 100, bairro: 100, cidade: 100, estado: 2, cep: 9,
  horarioAbertura: 5, horarioFechamento: 5, expedienteObservacoes: 500, timezone: 100
};
const campos = new Set([...Object.keys(textos), 'latitude', 'longitude', 'diasFuncionamento', 'ativo']);

export function validarEdicao(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return ['Envie um objeto JSON.'];
  const erros = [];
  if (!Object.keys(body).length) erros.push('Informe ao menos um campo.');
  for (const [campo, valor] of Object.entries(body)) {
    if (!campos.has(campo)) erros.push(`O campo '${campo}' não pode ser alterado.`);
    else if (campo in textos && (typeof valor !== 'string' || valor.trim().length > textos[campo])) erros.push(`O campo ${campo} deve ser um texto de até ${textos[campo]} caracteres.`);
    else if (['latitude', 'longitude'].includes(campo) && valor !== null && (typeof valor !== 'number' || !Number.isFinite(valor))) erros.push('Coordenadas devem ser números válidos ou nulas.');
    else if (campo === 'ativo' && typeof valor !== 'boolean') erros.push('O status deve ser booleano.');
    else if (campo === 'diasFuncionamento' && (!Array.isArray(valor) || !valor.length || valor.length > 7 || new Set(valor).size !== valor.length || valor.some(d => !Number.isInteger(d) || d < 0 || d > 6))) erros.push('Selecione dias de funcionamento válidos, sem repetição.');
  }
  return erros;
}

function serializar(unidade, quantidadeBarbeiros = 0) {
  const { adminEmail, recepcaoEmails, ...dados } = unidade.toObject();
  return { ...dados, quantidadeBarbeiros };
}

export async function listar(req, res, next) {
  try {
    const unidades = await Barbearia.find(filtroUnidades(req.usuario)).sort({ nome: 1 });
    const contagens = await Barbeiro.aggregate([
      { $match: { barbearia: { $in: unidades.map(u => u._id) }, ativo: true } },
      { $group: { _id: '$barbearia', total: { $sum: 1 } } }
    ]);
    const mapa = new Map(contagens.map(c => [String(c._id), c.total]));
    res.json(unidades.map(u => serializar(u, mapa.get(String(u._id)) ?? 0)));
  } catch (erro) { next(erro); }
}

export async function atualizar(req, res, next) {
  try {
    const filtro = { ...filtroUnidades(req.usuario), _id: req.params.id };
    const unidade = await Barbearia.findOne(filtro);
    if (!unidade) return res.status(404).json({ mensagem: 'Barbearia não encontrada ou não autorizada.' });
    const erros = validarEdicao(req.body);
    if (erros.length) return res.status(400).json({ mensagem: 'Dados inválidos.', erros });
    const dados = Object.fromEntries(Object.entries(req.body).map(([campo, valor]) => [campo, typeof valor === 'string' ? valor.trim() : valor]));
    if ('cep' in dados) dados.cep = dados.cep.replace('-', '');
    unidade.set(dados);
    await unidade.validate();
    // Revalida o proprietário na escrita e evita gravar uma configuração validada
    // sobre outra versão concorrente (ex.: abertura e fechamento em duas abas).
    const atualizada = await Barbearia.findOneAndUpdate(
      { ...filtro, updatedAt: unidade.updatedAt },
      { $set: dados },
      { returnDocument: 'after', runValidators: true }
    );
    if (!atualizada) return res.status(409).json({ mensagem: 'A barbearia foi alterada. Recarregue os dados antes de salvar.' });
    const quantidade = await Barbeiro.countDocuments({ barbearia: atualizada._id, ativo: true });
    res.json(serializar(atualizada, quantidade));
  } catch (erro) { next(erro); }
}
