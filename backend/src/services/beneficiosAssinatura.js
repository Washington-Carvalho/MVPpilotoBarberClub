import { Agendamento } from '../models/Agendamento.js';
import { Assinatura } from '../models/Assinatura.js';
import { PeriodoAssinatura } from '../models/PeriodoAssinatura.js';
import { ConsumoAssinatura } from '../models/ConsumoAssinatura.js';
import { erroContexto, validarIdContexto } from './contextoAgendamento.js';
import { comTravaAgenda } from './travaAgenda.js';
import { programaAtual } from './fidelidade.js';

export async function coberturaDisponivel({ assinatura, cliente, barbearia, servico, dataHora }) {
  validarIdContexto(assinatura, 'a assinatura');
  const contrato = await Assinatura.findOne({ _id: assinatura, cliente, barbearia, status: 'ativa' });
  if (!contrato) throw erroContexto(422, 'Assinatura indisponível para este cliente e unidade.');
  const periodo = await PeriodoAssinatura.findOne({ assinatura, aplicado: true, inicio: { $lte: new Date(dataHora) }, fim: { $gt: new Date(dataHora) } });
  const beneficio = periodo?.beneficios.find(b => String(b.servico) === String(servico));
  if (!beneficio) throw erroContexto(422, 'Não há período pago com cobertura para este serviço e data.');
  const utilizados = await ConsumoAssinatura.countDocuments({ periodo: periodo._id, servico });
  if (utilizados >= beneficio.quantidade) throw erroContexto(422, 'Os benefícios deste serviço estão esgotados.');
  return { assinatura: contrato._id, periodo: periodo._id, estado: 'selecionado' };
}

// Sob a trava da conclusão, captura a decisão vigente. A recuperação não usa
// o status futuro do contrato nem uma regra de fidelidade alterada depois.
export async function prepararConsumo(atendimento, concluidoEm) {
  if (!atendimento.cobertura?.assinatura) return {};
  const base = { assinatura: atendimento.cobertura.assinatura, periodo: atendimento.cobertura.periodo, geraFidelidade: false, regraFidelidadeVersao: 0 };
  try {
    const cfg = await programaAtual(atendimento.barbearia, concluidoEm);
    base.geraFidelidade = cfg.assinaturaGeraPontos === true;
    base.regraFidelidadeVersao = cfg.versao;
    const cobertura = await coberturaDisponivel({ assinatura: String(base.assinatura), cliente: atendimento.cliente, barbearia: atendimento.barbearia, servico: atendimento.servico, dataHora: concluidoEm });
    if (String(cobertura.periodo) !== String(base.periodo)) throw erroContexto(422, 'A conclusão ocorreu fora do período selecionado.');
    return { cobertura: { ...base, estado: 'pendente', motivo: '' } };
  } catch (erro) {
    return { cobertura: { ...base, estado: 'divergente', motivo: erro.contextoAgendamento ? erro.message : 'Não foi possível validar a cobertura. Revisão administrativa necessária.' } };
  }
}

export async function processarConsumo(id) {
  return comTravaAgenda(async () => {
    const item = await Agendamento.findById(id);
    if (!item || item.status !== 'concluido' || item.cobertura?.estado !== 'pendente') return false;
    let consumo = await ConsumoAssinatura.findOne({ agendamento: id });
    if (!consumo) {
      const periodo = await PeriodoAssinatura.findOne({ _id: item.cobertura.periodo, assinatura: item.cobertura.assinatura, cliente: item.cliente, barbearia: item.barbearia, aplicado: true, inicio: { $lte: item.concluidoEm }, fim: { $gt: item.concluidoEm } });
      const beneficio = periodo?.beneficios.find(b => String(b.servico) === String(item.servico));
      const quantidade = beneficio ? await ConsumoAssinatura.countDocuments({ periodo: periodo._id, servico: item.servico }) : 0;
      if (!beneficio || quantidade >= beneficio.quantidade) {
        await Agendamento.updateOne({ _id: id, 'cobertura.estado': 'pendente' }, { $set: { 'cobertura.estado': 'divergente', 'cobertura.motivo': 'Benefício indisponível na conclusão. Solicite revisão à unidade.' } });
        return false;
      }
      consumo = await ConsumoAssinatura.create({ agendamento: id, assinatura: item.cobertura.assinatura, periodo: periodo._id, cliente: item.cliente, barbearia: item.barbearia, servico: item.servico, data: item.concluidoEm, geraFidelidade: item.cobertura.geraFidelidade, regraFidelidadeVersao: item.cobertura.regraFidelidadeVersao });
    }
    if (String(consumo.cliente) !== String(item.cliente) || String(consumo.periodo) !== String(item.cobertura.periodo)) throw erroContexto(409, 'Consumo inconsistente; solicite revisão administrativa.');
    await Agendamento.updateOne({ _id: id, 'cobertura.estado': 'pendente' }, { $set: { 'cobertura.estado': 'consumido', 'cobertura.motivo': '' } });
    return true;
  });
}
