import mongoose from "mongoose";
import { enderecoSchema } from "./Endereco.js";

// Define o esquema (estrutura e validações) dos documentos da coleção 'clientes'
const clienteSchema = new mongoose.Schema(
  {
    nome: {
      type: String,
      required: [true, "O nome é obrigatório."],
      trim: true,
      maxlength: 100,
    },
    telefone: {
      type: String,
      required: [true, "O telefone é obrigatório."],
      trim: true,
      maxlength: 20,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true, // Converte automaticamente para minúsculas antes de salvar
      maxlength: 150,
      default: "",
    },
    senha: {
      type: String,
      select: false, // Oculta a senha nas consultas comuns (ex: Cliente.find()) por segurança
      default: "",   // Permite que cadastros rápidos pela recepção funcionem sem senha obrigatória
    },
    cadastradoPor: { type: String, trim: true, lowercase: true, select: false },
    observacoes: { type: String, trim: true, maxlength: 500, default: "" },
    ativo: { type: Boolean, default: true },
    favorita: { type: Boolean, default: false },
    endereco: { type: enderecoSchema, default: () => ({}), select: false },
  },
  // timestamps adiciona automaticamente os campos 'createdAt' e 'updatedAt'
  { timestamps: true, versionKey: false },
);

export const Cliente = mongoose.model("Cliente", clienteSchema);