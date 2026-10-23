import mongoose from 'mongoose';
import { beneficioPlanoSchema } from './Plano.js';

// Pagamento e competência são um único fato atômico. Não existe período pago
// sem evidência de pagamento nem pagamento confirmado sem competência.
const pagamento = new mongoose.Schema({
  valorEsperado: { type: Number, required: true, validate: Number.isSafeInteger },
  valorConfirmado: { type: Number, required: true, validate: Number.isSafeInteger },
  data: { type: Date, required: true },
  metodo: { type: String, enum: ['dinheiro', 'pix_presencial', 'cartao_presencial', 'outro'], required: true },
  responsavel: { type: String, required: true, select: false },
  referencia: { type: String, required: true },
  status: { type: String, enum: ['confirmado'], default: 'confirmado' },
  origemPagamento: { type: String, enum: ['manual'], default: 'manual' },
  provedor: { type: String, default: null },
  referenciaExterna: { type: String, default: null },
  identificadorEventoExterno: { type: String, default: null }
}, { _id: false });
const schema = new mongoose.Schema({
  assinatura: { type: mongoose.Schema.Types.ObjectId, ref: 'Assinatura', required: true },
  revisaoAnterior: { type: Number, required: true },
  acao: { type: String, enum: ['ativar', 'renovar'], required: true },
  aplicado: { type: Boolean, default: false },
  cliente: { type: mongoose.Schema.Types.ObjectId, ref: 'Cliente', required: true },
  barbearia: { type: mongoose.Schema.Types.ObjectId, ref: 'Barbearia', required: true },
  inicio: { type: Date, required: true },
  fim: { type: Date, required: true },
  dataInicial: { type: String, required: true },
  dataFinalExclusiva: { type: String, required: true },
  diaAncora: { type: Number, required: true, min: 1, max: 31 },
  timezone: { type: String, required: true },
  beneficios: { type: [beneficioPlanoSchema], required: true },
  pagamento: { type: pagamento, required: true }
}, { timestamps: true, versionKey: false });
schema.index({ assinatura: 1, inicio: 1 }, { unique: true });
schema.index({ barbearia: 1, 'pagamento.referencia': 1 }, { unique: true });
schema.index({ assinatura: 1, fim: -1 });
export const PeriodoAssinatura = mongoose.model('PeriodoAssinatura', schema);
