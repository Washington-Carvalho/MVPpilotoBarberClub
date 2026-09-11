export interface Barbeiro { _id: string; nome: string; telefone: string; especialidades: string; ativo: boolean; createdAt: string; updatedAt: string; }
export type BarbeiroPayload = Omit<Barbeiro, '_id' | 'createdAt' | 'updatedAt'>;
