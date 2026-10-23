import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  agendamento: { type: mongoose.Schema.Types.ObjectId, ref: 'Agendamento', required: true, unique: true },
  assinatura: { type: mongoose.Schema.Types.ObjectId, ref: 'Assinatura', required: true },
  periodo: { type: mongoose.Schema.Types.ObjectId, ref: 'PeriodoAssinatura', required: true },
  cliente: { type: mongoose.Schema.Types.ObjectId, ref: 'Cliente', required: true },
  barbearia: { type: mongoose.Schema.Types.ObjectId, ref: 'Barbearia', required: true },
  servico: { type: mongoose.Schema.Types.ObjectId, ref: 'Servico', required: true },
  data: { type: Date, required: true },
  geraFidelidade: { type: Boolean, required: true },
  regraFidelidadeVersao: { type: Number, required: true }
}, { timestamps: true, versionKey: false });
schema.index({ periodo: 1, servico: 1 });
schema.index({ assinatura: 1, data: -1, _id: -1 });
export const ConsumoAssinatura = mongoose.model('ConsumoAssinatura', schema);
