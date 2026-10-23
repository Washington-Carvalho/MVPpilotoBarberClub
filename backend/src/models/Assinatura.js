import mongoose from 'mongoose';
import { beneficioPlanoSchema } from './Plano.js';

const schema = new mongoose.Schema({
  cliente: { type: mongoose.Schema.Types.ObjectId, ref: 'Cliente', required: true },
  barbearia: { type: mongoose.Schema.Types.ObjectId, ref: 'Barbearia', required: true },
  plano: { type: mongoose.Schema.Types.ObjectId, required: true },
  planoVersao: { type: Number, required: true },
  nome: { type: String, required: true },
  precoCentavos: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  beneficios: { type: [beneficioPlanoSchema], required: true },
  politica: { type: String, enum: ['sem_acumulo'], default: 'sem_acumulo' },
  moeda: { type: String, enum: ['BRL'], default: 'BRL' },
  timezone: { type: String, required: true },
  status: { type: String, enum: ['pendente', 'ativa', 'suspensa', 'cancelada'], default: 'pendente' },
  aberta: { type: Boolean, default: true },
  referencia: { type: String, required: true },
  ativadaEm: { type: Date, default: null },
  cancelamentoSolicitadoEm: { type: Date, default: null },
  revisao: { type: Number, default: 0 }
}, { timestamps: true, versionKey: false });
schema.index({ cliente: 1, barbearia: 1 }, { unique: true, partialFilterExpression: { aberta: true } });
schema.index({ cliente: 1, referencia: 1 }, { unique: true });
schema.index({ barbearia: 1, createdAt: -1, _id: -1 });
export const Assinatura = mongoose.model('Assinatura', schema);
