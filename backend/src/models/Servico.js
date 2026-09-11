import mongoose from 'mongoose';

const servicoSchema = new mongoose.Schema(
  {
    nome: {
      type: String,
      required: [true, 'O nome é obrigatório.'],
      trim: true,
      maxlength: [100, 'O nome deve ter no máximo 100 caracteres.']
    },
    descricao: {
      type: String,
      trim: true,
      maxlength: [500, 'A descrição deve ter no máximo 500 caracteres.'],
      default: ''
    },
    preco: {
      type: Number,
      required: [true, 'O preço é obrigatório.'],
      min: [0.01, 'O preço deve ser maior que zero.']
    },
    duracao: {
      type: Number,
      required: [true, 'A duração é obrigatória.'],
      min: [1, 'A duração deve ser maior que zero.'],
      validate: {
        validator: Number.isInteger,
        message: 'A duração deve ser um número inteiro.'
      }
    },
    ativo: {
      type: Boolean,
      default: true
    }
  },
  { timestamps: true, versionKey: false }
);

export const Servico = mongoose.model('Servico', servicoSchema);
