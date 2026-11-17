import mongoose from 'mongoose';

const barbeariaSchema = new mongoose.Schema({
  nome: { type: String, required: true, trim: true, maxlength: 120, unique: true },
  descricao: { type: String, trim: true, maxlength: 500, default: '' },
  telefone: { type: String, trim: true, maxlength: 20, default: '' },
  endereco: { type: String, required: true, trim: true, maxlength: 200 },
  bairro: { type: String, required: true, trim: true, maxlength: 100 },
  cidade: { type: String, required: true, trim: true, maxlength: 100 },
  numero: { type: String, trim: true, maxlength: 20, default: '' },
  complemento: { type: String, trim: true, maxlength: 100, default: '' },
  estado: { type: String, trim: true, uppercase: true, match: /^([A-Z]{2})?$/, default: '' },
  cep: { type: String, match: /^(\d{8})?$/, default: '' },
  latitude: { type: Number, min: -90, max: 90, default: null },
  longitude: { type: Number, min: -180, max: 180, default: null },
  horarioAbertura: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/, default: '09:00' },
  horarioFechamento: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/, default: '18:00' },
  senha: { type: String, select: false },
  diasFuncionamento: { type: [Number], default: [1, 2, 3, 4, 5, 6], validate: {
    validator: dias => dias.length > 0 && new Set(dias).size === dias.length && dias.every(dia => Number.isInteger(dia) && dia >= 0 && dia <= 6),
    message: 'Informe dias únicos entre domingo (0) e sábado (6).'
  } },
  expedienteObservacoes: { type: String, trim: true, maxlength: 500, default: '' },
  timezone: { type: String, default: 'America/Sao_Paulo', validate: {
    validator: valor => { try { new Intl.DateTimeFormat('pt-BR', { timeZone: valor }); return true; } catch { return false; } },
    message: 'Fuso horário inválido.'
  } },
  adminEmail: { type: String, required: true, trim: true, lowercase: true, maxlength: 150, index: true },
  // Provisionado fora do formulário público; uma recepção não recebe acesso global.
  recepcaoEmails: { type: [String], default: [] },
  ativo: { type: Boolean, default: true }
}, { timestamps: true, versionKey: false });

barbeariaSchema.pre('validate', function () {
  if (this.horarioAbertura >= this.horarioFechamento) {
    this.invalidate('horarioFechamento', 'O fechamento deve ocorrer após a abertura no mesmo dia.');
  }
  if ((this.latitude == null) !== (this.longitude == null)) {
    this.invalidate('latitude', 'Informe latitude e longitude juntas, ou deixe ambas vazias.');
  }
});

export const Barbearia = mongoose.model('Barbearia', barbeariaSchema);
