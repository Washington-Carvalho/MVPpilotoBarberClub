import mongoose from 'mongoose';

const agendamentoSchema = new mongoose.Schema({
  // Opcional para preservar documentos antigos; novos cadastros derivam do profissional.
  barbearia: { type: mongoose.Schema.Types.ObjectId, ref: 'Barbearia', default: null },
  cliente: { type: mongoose.Schema.Types.ObjectId, ref: 'Cliente', required: [true, 'O cliente é obrigatório.'] },
  barbeiro: { type: mongoose.Schema.Types.ObjectId, ref: 'Barbeiro', required: [true, 'O barbeiro é obrigatório.'] },
  servico: { type: mongoose.Schema.Types.ObjectId, ref: 'Servico', required: [true, 'O serviço é obrigatório.'] },
  dataHora: { type: Date, required: [true, 'A data e hora são obrigatórias.'] },
  status: { type: String, enum: ['agendado', 'confirmado', 'concluido', 'cancelado'], default: 'agendado' },
  observacoes: { type: String, trim: true, maxlength: 500, default: '' },
  historico: [{ status: String, autor: String, data: { type: Date, default: Date.now } }]
}, { timestamps: true, versionKey: false });

export const Agendamento = mongoose.model('Agendamento', agendamentoSchema);
