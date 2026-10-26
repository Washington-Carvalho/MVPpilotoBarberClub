import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  cliente: { type: mongoose.Schema.Types.ObjectId, ref: 'Cliente', required: true },
  barbearia: { type: mongoose.Schema.Types.ObjectId, ref: 'Barbearia', required: true },
  agendamento: { type: mongoose.Schema.Types.ObjectId, ref: 'Agendamento' },
  tipo: { type: String, enum: ['credito', 'resgate', 'ajuste'], required: true },
  pontos: { type: Number, required: true, validate: v => Number.isSafeInteger(v) && v !== 0 },
  data: { type: Date, default: Date.now },
  referencia: { type: String, required: true, maxlength: 200 },
  programaVersao: { type: Number },
  descricao: { type: String, required: true, maxlength: 500 },
  responsavel: { type: String, required: true, select: false }
}, { versionKey: false });
schema.index({ referencia: 1 }, { unique: true });
schema.index({ barbearia: 1, tipo: 1, data: 1 });
schema.index({ agendamento: 1 }, { unique: true, partialFilterExpression: { tipo: 'credito' } });
schema.index({ barbearia: 1, cliente: 1, data: -1, _id: -1 });
schema.index({ cliente: 1, barbearia: 1 });
export const MovimentoFidelidade = mongoose.model('MovimentoFidelidade', schema);
