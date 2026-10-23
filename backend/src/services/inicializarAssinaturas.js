import { Plano } from '../models/Plano.js';
import { Assinatura } from '../models/Assinatura.js';
import { PeriodoAssinatura } from '../models/PeriodoAssinatura.js';
import { ConsumoAssinatura } from '../models/ConsumoAssinatura.js';
import { EventoAssinatura } from '../models/EventoAssinatura.js';
import { ServicoUnidade } from '../models/ServicoUnidade.js';

export async function inicializarAssinaturas() {
  await Promise.all([Plano, Assinatura, PeriodoAssinatura, ConsumoAssinatura, EventoAssinatura, ServicoUnidade].map(model => model.createIndexes()));
}
