import mongoose from 'mongoose';

const clienteSchema = new mongoose.Schema({
  nome: { type: String, required: [true, 'O nome é obrigatório.'], trim: true, maxlength: 100 },
  telefone: { type: String, required: [true, 'O telefone é obrigatório.'], trim: true, maxlength: 20 },
  email: { type: String, trim: true, lowercase: true, maxlength: 150, default: '' },
  observacoes: { type: String, trim: true, maxlength: 500, default: '' },
  ativo: { type: Boolean, default: true },
  favorita: { type: Boolean, default: false }
}, { timestamps: true, versionKey: false });

export const Cliente = mongoose.model('Cliente', clienteSchema);
