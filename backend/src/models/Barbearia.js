import mongoose from 'mongoose';

const barbeariaSchema = new mongoose.Schema({
  nome: { type: String, required: true, trim: true, maxlength: 120, unique: true },
  descricao: { type: String, trim: true, maxlength: 500, default: '' },
  telefone: { type: String, trim: true, maxlength: 20, default: '' },
  endereco: { type: String, required: true, trim: true, maxlength: 200 },
  bairro: { type: String, required: true, trim: true, maxlength: 100 },
  cidade: { type: String, required: true, trim: true, maxlength: 100 },
  adminEmail: { type: String, required: true, trim: true, lowercase: true, maxlength: 150 },
  ativo: { type: Boolean, default: true }
}, { timestamps: true, versionKey: false });

export const Barbearia = mongoose.model('Barbearia', barbeariaSchema);
