import mongoose from 'mongoose';

// Versões imutáveis: uma edição não altera a regra de uma conclusão anterior.
const schema = new mongoose.Schema({
  barbearia: { type: mongoose.Schema.Types.ObjectId, ref: 'Barbearia', required: true },
  versao: { type: Number, required: true, min: 1 },
  vigenteDesde: { type: Date, required: true },
  ativo: { type: Boolean, required: true },
  assinaturaGeraPontos: { type: Boolean, default: false },
  nome: { type: String, required: true, trim: true, maxlength: 100 },
  pontosPorAtendimento: { type: Number, required: true, min: 1, max: 1000, validate: Number.isInteger },
  pontosParaRecompensa: { type: Number, required: true, min: 1, max: 1000000, validate: Number.isInteger },
  beneficio: { type: String, required: true, trim: true, maxlength: 500 },
  responsavel: { type: String, required: true, select: false }
}, { versionKey: false });
schema.index({ barbearia: 1, versao: 1 }, { unique: true });
schema.index({ barbearia: 1, vigenteDesde: -1 });
export const ProgramaFidelidade = mongoose.model('ProgramaFidelidade', schema);
