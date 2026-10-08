export interface BarbeariaResumo { _id: string; nome: string; }
export interface Barbeiro { _id: string; nome: string; telefone: string; especialidades: string; ativo: boolean; barbearia: BarbeariaResumo; createdAt: string; updatedAt: string; gestor?: boolean; vinculoProprio?: boolean; podeVincularGestor?: boolean; }
export type BarbeiroPayload = Pick<Barbeiro, 'nome' | 'telefone' | 'especialidades' | 'ativo'> & { barbearia: string };
