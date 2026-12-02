import mongoose from 'mongoose';

const barbeiroSchema = new mongoose.Schema({
  barbearia: { type: mongoose.Schema.Types.ObjectId, ref: 'Barbearia', required: [true, 'A barbearia é obrigatória.'], index: true },
  nome: { type: String, required: [true, 'O nome é obrigatório.'], trim: true, maxlength: 100 },
  telefone: { type: String, trim: true, maxlength: 20, default: '' },
  email: { type: String, trim: true, lowercase: true, maxlength: 150, default: '', index: true },
  senha: { type: String, select: false, default: "" },
  especialidades: { type: String, trim: true, maxlength: 300, default: '' },
  ativo: { type: Boolean, default: true }
}, { timestamps: true, versionKey: false });

export const Barbeiro = mongoose.model('Barbeiro', barbeiroSchema);
