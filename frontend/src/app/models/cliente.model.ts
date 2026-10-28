export interface Cliente { podeEditar?: boolean; _id: string; nome: string; telefone: string; email: string; observacoes: string; ativo: boolean; createdAt: string; updatedAt: string; }
export type ClientePayload = Omit<Cliente, '_id' | 'createdAt' | 'updatedAt' | 'podeEditar'>;
