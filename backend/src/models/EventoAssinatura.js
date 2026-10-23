import mongoose from 'mongoose';

// Comando durável e auditável; aplicacao pode ser retomada sob a trava.
const schema = new mongoose.Schema({
  assinatura: { type: mongoose.Schema.Types.ObjectId, ref: 'Assinatura', required: true },
  barbearia: { type: mongoose.Schema.Types.ObjectId, ref: 'Barbearia', required: true },
  referencia: { type: String, required: true },
  acao: { type: String, enum: ['ativar', 'renovar', 'suspender', 'reativar', 'cancelar'], required: true },
  justificativa: { type: String, required: true, maxlength: 500 },
  responsavel: { type: String, required: true, select: false },
  revisaoAnterior: { type: Number, required: true },
  periodo: { type: mongoose.Schema.Types.ObjectId, ref: 'PeriodoAssinatura', default: null },
  aplicado: { type: Boolean, default: false }
}, { timestamps: true, versionKey: false });
schema.index({ barbearia: 1, referencia: 1 }, { unique: true });
schema.index({ assinatura: 1, createdAt: -1 });
export const EventoAssinatura = mongoose.model('EventoAssinatura', schema);
