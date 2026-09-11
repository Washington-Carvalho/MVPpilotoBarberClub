export interface Servico {
  _id: string;
  nome: string;
  descricao?: string;
  preco: number;
  duracao: number;
  ativo: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ServicoPayload = Pick<Servico, 'nome' | 'preco' | 'duracao' | 'ativo'> & {
  descricao?: string;
};
