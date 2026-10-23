import mongoose from 'mongoose';

// Adesão explícita ao catálogo global legado, sem duplicar o serviço.
const schema = new mongoose.Schema({
  barbearia: { type: mongoose.Schema.Types.ObjectId, ref: 'Barbearia', required: true },
  servico: { type: mongoose.Schema.Types.ObjectId, ref: 'Servico', required: true },
  ativo: { type: Boolean, default: true },
  responsavel: { type: String, required: true, select: false }
}, { timestamps: true, versionKey: false });
schema.index({ barbearia: 1, servico: 1 }, { unique: true });
export const ServicoUnidade = mongoose.model('ServicoUnidade', schema);
