import mongoose from 'mongoose';
import { Barbearia } from '../models/Barbearia.js';
import { Barbeiro } from '../models/Barbeiro.js';
import { filtroUnidades } from './autorizacaoUnidade.js';

export function erroContexto(status, mensagem) {
  return Object.assign(new Error(mensagem), { status, contextoAgendamento: true });
}

export function validarIdContexto(id, campo) {
  if (typeof id !== 'string' || !mongoose.isObjectIdOrHexString(id)) throw erroContexto(400, `Informe ${campo} com ID válido.`);
}

export async function unidadeAtiva(id) {
  validarIdContexto(id, 'a barbearia');
  const unidade = await Barbearia.findOne({ _id: id, ativo: true }).select('_id horarioAbertura horarioFechamento diasFuncionamento timezone');
  if (!unidade) throw erroContexto(404, 'Barbearia não encontrada ou inativa.');
  return unidade;
}

export async function contextoAgendamento({ barbearia, barbeiro, usuario }) {
  validarIdContexto(barbeiro, 'o profissional');
  // Cliente deve informar unidade. Gestão legada pode derivá-la do profissional.
  if (usuario?.perfil === 'cliente' || barbearia !== undefined) validarIdContexto(barbearia, 'a barbearia');
  const profissional = await Barbeiro.findOne({ _id: barbeiro, ativo: true }).select('_id barbearia');
  if (!profissional || !profissional.barbearia) throw erroContexto(400, 'Profissional indisponível.');
  if (barbearia !== undefined && String(profissional.barbearia) !== barbearia.toLowerCase()) throw erroContexto(400, 'O profissional não pertence à barbearia selecionada.');
  const unidade = await unidadeAtiva(String(profissional.barbearia));
  if (['admin', 'recepcao'].includes(usuario?.perfil)) {
    const autorizada = await Barbearia.exists({ ...filtroUnidades(usuario), _id: unidade._id });
    if (!autorizada) throw erroContexto(403, 'Você não possui permissão para agendar nesta unidade.');
  }
  return { barbeiro: profissional._id, barbearia: profissional.barbearia };
}
