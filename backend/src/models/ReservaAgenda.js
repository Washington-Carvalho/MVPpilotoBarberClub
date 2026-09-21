import mongoose from 'mongoose';

const reservaAgendaSchema = new mongoose.Schema({
  barbeiro: { type: mongoose.Schema.Types.ObjectId, ref: 'Barbeiro', required: true },
  minuto: { type: Date, required: true },
  agendamento: { type: mongoose.Schema.Types.ObjectId, ref: 'Agendamento', required: true, index: true },
  operacao: { type: String, required: true }
}, { timestamps: true, versionKey: false });

reservaAgendaSchema.index({ barbeiro: 1, minuto: 1 }, { unique: true });

export const ReservaAgenda = mongoose.model('ReservaAgenda', reservaAgendaSchema);
