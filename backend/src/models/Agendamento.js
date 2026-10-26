import mongoose from 'mongoose';

const agendamentoSchema = new mongoose.Schema({
  // Opcional para preservar documentos antigos; novos cadastros derivam do profissional.
  barbearia: { type: mongoose.Schema.Types.ObjectId, ref: 'Barbearia', default: null },
  cliente: { type: mongoose.Schema.Types.ObjectId, ref: 'Cliente', required: [true, 'O cliente é obrigatório.'] },
  barbeiro: { type: mongoose.Schema.Types.ObjectId, ref: 'Barbeiro', required: [true, 'O barbeiro é obrigatório.'] },
  servico: { type: mongoose.Schema.Types.ObjectId, ref: 'Servico', required: [true, 'O serviço é obrigatório.'] },
  dataHora: { type: Date, required: [true, 'A data e hora são obrigatórias.'] },
  fimHora: { type: Date, default: null },
  duracaoMinutos: { type: Number, min: 1, default: null },
  precoRegistrado: { type: Number, min: 0, default: null },
  timezone: { type: String, default: null },
  operacaoAgenda: { type: String, select: false },
  status: { type: String, enum: ['agendado', 'confirmado', 'em_atendimento', 'concluido', 'cancelado'], default: 'agendado' },
  iniciadoEm: { type: Date, default: null },
  concluidoEm: { type: Date, default: null },
  cobertura: { type: new mongoose.Schema({
    assinatura: { type: mongoose.Schema.Types.ObjectId, ref: 'Assinatura', required: true },
    periodo: { type: mongoose.Schema.Types.ObjectId, ref: 'PeriodoAssinatura', required: true },
    estado: { type: String, enum: ['selecionado', 'pendente', 'consumido', 'divergente', 'avulso'], required: true },
    motivo: { type: String, default: '', maxlength: 500 },
    geraFidelidade: { type: Boolean, default: false },
    regraFidelidadeVersao: { type: Number, default: 0 }
  }, { _id: false }), default: null },
  fidelidade: { type: new mongoose.Schema({ estado: { type: String, enum: ['pendente', 'processado', 'ignorado'] } }, { _id: false }), default: null, select: false },
  observacoes: { type: String, trim: true, maxlength: 500, default: '' },
  historico: [{ status: String, autor: String, acao: String, dataAnterior: Date, barbeariaAnterior: mongoose.Schema.Types.ObjectId, barbeiroAnterior: mongoose.Schema.Types.ObjectId, servicoAnterior: mongoose.Schema.Types.ObjectId, data: { type: Date, default: Date.now } }]
}, { timestamps: true, versionKey: false });

agendamentoSchema.index({ cliente: 1, status: 1, dataHora: -1 });
agendamentoSchema.index({ barbearia: 1, dataHora: 1 });
agendamentoSchema.index({ barbeiro: 1, status: 1, dataHora: 1 });
agendamentoSchema.index({ barbearia: 1, 'fidelidade.estado': 1, concluidoEm: 1 });
agendamentoSchema.index({ barbearia: 1, 'cobertura.estado': 1, concluidoEm: 1 });
agendamentoSchema.set('toJSON', { transform: (_documento, retorno) => { delete retorno.operacaoAgenda; return retorno; } });

export const Agendamento = mongoose.model('Agendamento', agendamentoSchema);
