import { Barbearia } from '../models/Barbearia.js';
import { Agendamento } from '../models/Agendamento.js';
import { MovimentoFidelidade } from '../models/MovimentoFidelidade.js';
import { filtroUnidades, profissionalDaSessao } from '../services/autorizacaoUnidade.js';
import { erroContexto } from '../services/contextoAgendamento.js';
import { paginacao } from '../services/paginacao.js';
import { clienteFidelidade, configurarPrograma, objectId, programaAtual, recuperarCreditos, registrarMovimento, saldoFidelidade, somenteCampos, unidadeFidelidade } from '../services/fidelidade.js';

export const programaPublico = p => ({ versao: p.versao, ativo: p.ativo, assinaturaGeraPontos: p.assinaturaGeraPontos ?? false, nome: p.nome, pontosPorAtendimento: p.pontosPorAtendimento, pontosParaRecompensa: p.pontosParaRecompensa, beneficio: p.beneficio });
const paginaDe = (itens, pagina, limite) => ({ itens: itens.slice(0, limite), pagina, temProxima: itens.length > limite });
const executar = operacao => async (req, res, next) => { try { res.json(await operacao(req)); } catch (erro) { next(erro); } };

export const unidades = executar(async req => {
  const { pagina, limite } = paginacao(req.query);
  let filtro;
  if (req.usuario.perfil === 'admin') filtro = filtroUnidades(req.usuario);
  else if (req.usuario.perfil === 'barbeiro') {
    const profissional = await profissionalDaSessao(req.usuario);
    if (!profissional) throw erroContexto(403, 'Vínculo profissional não encontrado.');
    filtro = { _id: profissional.barbearia };
  } else {
    // Unidades inativas continuam disponíveis para consultar o próprio extrato.
    await clienteFidelidade(req.usuario);
    filtro = {};
  }
  const itens = await Barbearia.find(filtro).select('_id nome ativo').sort({ nome: 1, _id: 1 }).skip((pagina - 1) * limite).limit(limite + 1);
  return paginaDe(itens, pagina, limite);
});

export const minha = executar(async req => {
  somenteCampos(req.query, ['pagina', 'limite']);
  const { pagina, limite } = paginacao(req.query);
  const cliente = await clienteFidelidade(req.usuario);
  const unidade = await unidadeFidelidade(req.usuario, req.params.unidade);
  const [cfg, saldo, itens] = await Promise.all([
    programaAtual(unidade._id), saldoFidelidade(cliente._id, unidade._id),
    MovimentoFidelidade.find({ cliente: cliente._id, barbearia: unidade._id }).select('tipo pontos data descricao programaVersao').sort({ data: -1, _id: -1 }).skip((pagina - 1) * limite).limit(limite + 1)
  ]);
  return { unidade, programa: programaPublico(cfg), ...saldo, extrato: paginaDe(itens, pagina, limite) };
});

export const programa = executar(async req => {
  const unidade = await unidadeFidelidade(req.usuario, req.params.unidade);
  const cfg = await programaAtual(unidade._id);
  const pendentes = req.usuario.perfil === 'admin' ? await Agendamento.countDocuments({ barbearia: unidade._id, 'fidelidade.estado': 'pendente' }) : 0;
  return { unidade, programa: programaPublico(cfg), pendentes };
});
export const salvarPrograma = executar(async req => programaPublico(await configurarPrograma(req.usuario, req.params.unidade, req.body)));

export const participantes = executar(async req => {
  const unidade = await unidadeFidelidade(req.usuario, req.params.unidade);
  const { pagina, limite } = paginacao(req.query);
  const itens = await MovimentoFidelidade.aggregate([
    { $match: { barbearia: objectId(unidade._id) } },
    { $group: { _id: '$cliente', saldo: { $sum: '$pontos' }, quantidade: { $sum: 1 } } },
    { $sort: { _id: 1 } }, { $skip: (pagina - 1) * limite }, { $limit: limite + 1 },
    { $lookup: { from: 'clientes', localField: '_id', foreignField: '_id', as: 'cadastro', pipeline: [{ $project: { nome: 1 } }] } },
    { $project: { _id: 1, saldo: 1, versaoSaldo: { $toString: '$quantidade' }, nome: { $ifNull: [{ $arrayElemAt: ['$cadastro.nome', 0] }, 'Cliente não disponível'] } } }
  ]);
  return paginaDe(itens, pagina, limite);
});

export const movimentos = executar(async req => {
  const unidade = await unidadeFidelidade(req.usuario, req.params.unidade);
  const { pagina, limite } = paginacao(req.query);
  const itens = await MovimentoFidelidade.find({ barbearia: unidade._id }).select('cliente tipo pontos data descricao programaVersao').populate({ path: 'cliente', select: 'nome' }).sort({ data: -1, _id: -1 }).skip((pagina - 1) * limite).limit(limite + 1);
  return paginaDe(itens, pagina, limite);
});
export const resgatar = executar(async req => {
  const item = await registrarMovimento(req.usuario, req.params.unidade, req.body, 'resgate');
  return { _id: item._id, mensagem: 'Benefício resgatado.', pontos: item.pontos };
});
export const ajustar = executar(async req => {
  const item = await registrarMovimento(req.usuario, req.params.unidade, req.body, 'ajuste');
  return { _id: item._id, mensagem: 'Ajuste registrado.', pontos: item.pontos };
});
export const recuperar = executar(async req => {
  somenteCampos(req.body, []);
  const unidade = await unidadeFidelidade(req.usuario, req.params.unidade, true);
  return recuperarCreditos(unidade._id);
});
