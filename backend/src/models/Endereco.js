import mongoose from 'mongoose';

export const enderecoSchema = new mongoose.Schema({
  cep: { type: String, trim: true, match: /^(\d{8})?$/, default: '' },
  logradouro: { type: String, trim: true, maxlength: 200, default: '' },
  numero: { type: String, trim: true, maxlength: 20, default: '' },
  complemento: { type: String, trim: true, maxlength: 100, default: '' },
  bairro: { type: String, trim: true, maxlength: 100, default: '' },
  cidade: { type: String, trim: true, maxlength: 100, default: '' },
  estado: { type: String, trim: true, uppercase: true, match: /^([A-Z]{2})?$/, default: '' },
  latitude: { type: Number, min: -90, max: 90, default: null },
  longitude: { type: Number, min: -180, max: 180, default: null }
}, { _id: false });

enderecoSchema.pre('validate', function () {
  if ((this.latitude == null) !== (this.longitude == null)) {
    this.invalidate('latitude', 'Informe as duas coordenadas ou deixe ambas vazias.');
  }
});
