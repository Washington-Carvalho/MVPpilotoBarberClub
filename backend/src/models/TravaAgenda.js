import mongoose from 'mongoose';

// Sem TTL: expirar uma trava de operação ainda ativa permitiria dois escritores.
const schema = new mongoose.Schema({
  _id: String,
  operacao: { type: String, required: true },
  iniciadaEm: { type: Date, default: Date.now }
}, { versionKey: false });
export const TravaAgenda = mongoose.model('TravaAgenda', schema);
