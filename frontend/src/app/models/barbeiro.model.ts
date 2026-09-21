export interface BarbeariaResumo { _id: string; nome: string; }
export interface Barbeiro { _id: string; nome: string; telefone: string; especialidades: string; ativo: boolean; barbearia: BarbeariaResumo; createdAt: string; updatedAt: string; }
export type BarbeiroPayload = Omit<Barbeiro, '_id' | 'barbearia' | 'createdAt' | 'updatedAt'> & { barbearia: string };
