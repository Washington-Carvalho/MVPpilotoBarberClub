import { Barbearia } from './barbearia.model';

export type BarbeariaPublica = Omit<Barbearia, 'ativo' | 'expedienteObservacoes'>;
