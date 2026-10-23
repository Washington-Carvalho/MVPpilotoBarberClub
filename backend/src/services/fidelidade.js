import mongoose from 'mongoose';
import { ProgramaFidelidade } from '../models/ProgramaFidelidade.js';
import { MovimentoFidelidade } from '../models/MovimentoFidelidade.js';
import { Agendamento } from '../models/Agendamento.js';
import { Cliente } from '../models/Cliente.js';
import { Barbearia } from '../models/Barbearia.js';
import { erroContexto, validarIdContexto } from './contextoAgendamento.js';
import { filtroUnidades, profissionalDaSessao } from './autorizacaoUnidade.js';
import { comTravaAgenda } from './travaAgenda.js';

export const programaInicial = { versao: 0, ativo: false, assinaturaGeraPontos: false, nome: 'Programa de Fidelidade', pontosPorAtendimento: 1, pontosParaRecompensa: 10, beneficio: 'Benefício definido pela barbearia' };
export const objectId = id => new mongoose.Types.ObjectId(String(id));
export async function programaAtual(barbearia, instante = new Date()) {
  return await ProgramaFidelidade.findOne({ barbearia, vigenteDesde: { $lte: instante } }).sort({ vigenteDesde: -1, versao: -1 }) ?? { ...programaInicial };
}
export function somenteCampos(body, campos) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(c => !campos.includes(c))) throw erroContexto(400, 'Dados da operação inválidos.');
}
export async function unidadeFidelidade(usuario, id, apenasGestor = false) {
  validarIdContexto(id, 'a unidade');
  let filtro = { _id: id };
  if (usuario.perfil === 'admin') filtro = { ...filtro, ...filtroUnidades(usuario) };
  else if (!apenasGestor && usuario.perfil === 'barbeiro') {
    const profissional = await profissionalDaSessao(usuario);
    if (!profissional || String(profissional.barbearia) !== id) throw erroContexto(403, 'Unidade não autorizada.');
  } else if (apenasGestor || usuario.perfil !== 'cliente') throw erroContexto(403, 'Seu perfil não pode executar esta operação.');
  const unidade = await Barbearia.findOne(filtro).select('_id nome ativo');
  if (!unidade) throw erroContexto(404, 'Unidade não encontrada ou não autorizada.');
  return unidade;
}
export async function clienteFidelidade(usuario) {
  const cliente = await Cliente.findOne({ email: usuario.email, ativo: true }).select('_id nome');
  if (!cliente) throw erroContexto(404, 'Cliente não encontrado.');
  return cliente;
}
export async function saldoFidelidade(cliente, barbearia) {
  // Saldo e versão vêm do mesmo snapshot. ObjectIds de processos diferentes
  // não garantem ordem de inserção; a contagem do extrato imutável garante.
  const totais = await MovimentoFidelidade.aggregate([
    { $match: { cliente: objectId(cliente), barbearia: objectId(barbearia) } },
    { $group: { _id: null, saldo: { $sum: '$pontos' }, quantidade: { $sum: 1 } } }
  ]);
  return { saldo: totais[0]?.saldo ?? 0, versaoSaldo: String(totais[0]?.quantidade ?? 0) };
}

export async function configurarPrograma(usuario, barbearia, body) {
  somenteCampos(body, ['versao', 'ativo', 'nome', 'pontosPorAtendimento', 'pontosParaRecompensa', 'beneficio', 'assinaturaGeraPontos']);
  if (body.assinaturaGeraPontos !== undefined && typeof body.assinaturaGeraPontos !== 'boolean') throw erroContexto(400, 'Informe uma opção válida de pontos para assinaturas.');
  if (!Number.isInteger(body.versao) || body.versao < 0 || typeof body.ativo !== 'boolean' || typeof body.nome !== 'string' || !body.nome.trim() || body.nome.trim().length > 100 || typeof body.beneficio !== 'string' || !body.beneficio.trim() || body.beneficio.trim().length > 500 || !Number.isInteger(body.pontosPorAtendimento) || body.pontosPorAtendimento < 1 || body.pontosPorAtendimento > 1000 || !Number.isInteger(body.pontosParaRecompensa) || body.pontosParaRecompensa < 1 || body.pontosParaRecompensa > 1000000) throw erroContexto(400, 'Informe nome, benefício e quantidades inteiras de pontos dentro dos limites.');
  return comTravaAgenda(async () => {
    await unidadeFidelidade(usuario, barbearia, true);
    const anterior = await ProgramaFidelidade.findOne({ barbearia }).sort({ versao: -1 });
    if (body.versao !== (anterior?.versao ?? 0)) throw erroContexto(409, 'O programa foi alterado. Atualize antes de salvar.');
    const ultimaConclusao = await Agendamento.findOne({ barbearia, concluidoEm: { $ne: null } }).sort({ concluidoEm: -1 }).select('concluidoEm');
    // Nunca aplica uma nova regra retroativamente, inclusive no mesmo milissegundo.
    const vigenteDesde = new Date(Math.max(Date.now(), (anterior?.vigenteDesde?.getTime() ?? 0) + 1, (ultimaConclusao?.concluidoEm?.getTime() ?? 0) + 1));
    return ProgramaFidelidade.create({ ...body, assinaturaGeraPontos: body.assinaturaGeraPontos ?? anterior?.assinaturaGeraPontos ?? false, nome: body.nome.trim(), beneficio: body.beneficio.trim(), barbearia, versao: body.versao + 1, vigenteDesde, responsavel: usuario.email });
  });
}

// A pendência é gravada atomicamente com status/concluidoEm. Créditos são somente positivos.
// Esta operação não usa a trava da agenda: sua falha nunca invalida a conclusão.
export async function processarCredito(id) {
  const item = await Agendamento.findById(id).select('+fidelidade');
  if (!item || item.status !== 'concluido' || item.fidelidade?.estado !== 'pendente') return false;
  if (item.cobertura && !['consumido', 'avulso'].includes(item.cobertura.estado)) return false;
  if (item.cobertura?.estado === 'consumido' && !item.cobertura.geraFidelidade) {
    await Agendamento.updateOne({ _id: item._id, 'fidelidade.estado': 'pendente' }, { $set: { 'fidelidade.estado': 'ignorado' } });
    return true;
  }
  const cfg = item.barbearia && item.concluidoEm ? await programaAtual(item.barbearia, item.concluidoEm) : null;
  if (cfg?.ativo) {
    try {
      await MovimentoFidelidade.updateOne({ referencia: `atendimento:${item._id}` }, { $setOnInsert: {
        cliente: item.cliente, barbearia: item.barbearia, agendamento: item._id, tipo: 'credito',
        pontos: cfg.pontosPorAtendimento, data: item.concluidoEm, referencia: `atendimento:${item._id}`,
        programaVersao: cfg.versao, descricao: cfg.nome, responsavel: 'sistema'
      } }, { upsert: true, runValidators: true });
    } catch (erro) {
      if (erro.code !== 11000) throw erro;
      const existente = await MovimentoFidelidade.findOne({ referencia: `atendimento:${item._id}`, agendamento: item._id, cliente: item.cliente, barbearia: item.barbearia, tipo: 'credito' });
      if (!existente) throw erro; // Uma colisão inesperada não pode apagar a pendência.
    }
  }
  await Agendamento.updateOne({ _id: item._id, status: 'concluido', 'fidelidade.estado': 'pendente' }, { $set: { 'fidelidade.estado': cfg?.ativo ? 'processado' : 'ignorado' } });
  return true;
}
export async function recuperarCreditos(barbearia, limite = 50) {
  const pendentes = await Agendamento.find({ barbearia, status: 'concluido', 'fidelidade.estado': 'pendente' }).sort({ concluidoEm: 1, _id: 1 }).limit(limite).select('_id');
  let processados = 0, falhas = 0;
  for (const item of pendentes) {
    try { await processarCredito(item._id); processados++; } catch { falhas++; }
  }
  return { processados, falhas, restantes: await Agendamento.countDocuments({ barbearia, 'fidelidade.estado': 'pendente' }) };
}

export async function registrarMovimento(usuario, barbearia, body, tipo) {
  if (!['ajuste', 'resgate'].includes(tipo)) throw erroContexto(400, 'Tipo de operação inválido.');
  const ajuste = tipo === 'ajuste';
  somenteCampos(body, ajuste ? ['cliente', 'pontos', 'descricao', 'referencia'] : ['cliente', 'versaoSaldo', 'programaVersao']);
  validarIdContexto(body.cliente, 'o cliente');
  if (ajuste && (!Number.isInteger(body.pontos) || !body.pontos || Math.abs(body.pontos) > 1000000 || typeof body.descricao !== 'string' || body.descricao.trim().length < 5 || body.descricao.trim().length > 500 || typeof body.referencia !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.referencia))) throw erroContexto(400, 'Informe pontos inteiros, justificativa e referência válida para o ajuste.');
  if (!ajuste && (typeof body.versaoSaldo !== 'string' || !/^(0|[1-9][0-9]{0,14})$/.test(body.versaoSaldo) || !Number.isInteger(body.programaVersao))) throw erroContexto(400, 'Atualize o saldo e selecione uma recompensa disponível.');
  return comTravaAgenda(async () => {
    const unidade = await unidadeFidelidade(usuario, barbearia, ajuste);
    if (usuario.perfil === 'cliente') throw erroContexto(403, 'O resgate deve ser confirmado pela equipe.');
    const referencia = ajuste ? `ajuste:${barbearia}:${body.referencia}` : `resgate:${barbearia}:${body.cliente}:${body.versaoSaldo}`;
    const existente = await MovimentoFidelidade.findOne({ referencia });
    if (existente) {
      if (String(existente.cliente) !== body.cliente || (ajuste && (existente.pontos !== body.pontos || existente.descricao !== body.descricao.trim()))) throw erroContexto(409, 'Referência já usada por outra operação.');
      return existente;
    }
    if (!await Cliente.exists({ _id: body.cliente, ativo: true })) throw erroContexto(404, 'Cliente não encontrado.');
    const cfg = await programaAtual(barbearia);
    const { saldo, versaoSaldo } = await saldoFidelidade(body.cliente, barbearia);
    if (!ajuste && (!unidade.ativo || !cfg.ativo)) throw erroContexto(422, 'Programa indisponível para resgate.');
    if (!ajuste && (versaoSaldo !== body.versaoSaldo || cfg.versao !== body.programaVersao)) throw erroContexto(409, 'O saldo ou benefício mudou. Atualize antes de resgatar.');
    const pontos = ajuste ? body.pontos : -cfg.pontosParaRecompensa;
    if (saldo + pontos < 0) throw erroContexto(422, 'Pontos insuficientes para esta operação.');
    return MovimentoFidelidade.create({ cliente: body.cliente, barbearia, tipo, pontos, referencia,
      programaVersao: cfg.versao, descricao: ajuste ? body.descricao.trim() : cfg.beneficio, responsavel: usuario.email });
  });
}
