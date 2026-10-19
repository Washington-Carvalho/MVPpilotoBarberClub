import { ProgramaFidelidade } from '../models/ProgramaFidelidade.js';
import { MovimentoFidelidade } from '../models/MovimentoFidelidade.js';

// A API só aceita operações depois das garantias de unicidade estarem prontas.
// createIndexes não apaga índices nem migra documentos existentes.
export async function inicializarFidelidade() {
  await Promise.all([ProgramaFidelidade.createIndexes(), MovimentoFidelidade.createIndexes()]);
}
