import mongoose from 'mongoose';

export const beneficioPlanoSchema = new mongoose.Schema({
  servico: { type: mongoose.Schema.Types.ObjectId, ref: 'Servico', required: true },
  nome: { type: String, required: true, maxlength: 100 },
  quantidade: { type: Number, required: true, min: 1, max: 100, validate: Number.isInteger }
}, { _id: false });

// Cada documento é uma versão; plano identifica a família de versões.
const schema = new mongoose.Schema({
  plano: { type: mongoose.Schema.Types.ObjectId, required: true },
  barbearia: { type: mongoose.Schema.Types.ObjectId, ref: 'Barbearia', required: true },
  versao: { type: Number, required: true, min: 1, validate: Number.isInteger },
  nome: { type: String, required: true, trim: true, maxlength: 100 },
  descricao: { type: String, default: '', maxlength: 500 },
  precoCentavos: { type: Number, required: true, min: 1, max: 100000000, validate: Number.isSafeInteger },
  moeda: { type: String, enum: ['BRL'], default: 'BRL' },
  periodicidade: { type: String, enum: ['mensal'], default: 'mensal' },
  politica: { type: String, enum: ['sem_acumulo'], default: 'sem_acumulo' },
  beneficios: { type: [beneficioPlanoSchema], required: true, validate: v => v.length > 0 && v.length <= 30 },
  ativo: { type: Boolean, required: true },
  responsavel: { type: String, required: true, select: false }
}, { timestamps: true, versionKey: false });
schema.index({ plano: 1, versao: 1 }, { unique: true });
schema.index({ barbearia: 1, plano: 1, versao: -1 });
export const Plano = mongoose.model('Plano', schema);
