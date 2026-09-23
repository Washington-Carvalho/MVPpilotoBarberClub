export interface BarbeariaEdicao {
  nome: string;
  descricao: string;
  telefone: string;
  endereco: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  estado: string;
  cep: string;
  latitude: number | null;
  longitude: number | null;
  horarioAbertura: string;
  horarioFechamento: string;
  diasFuncionamento: number[];
  expedienteObservacoes: string;
  timezone: string;
  ativo: boolean;
}

export interface Barbearia extends BarbeariaEdicao {
  _id: string;
  quantidadeBarbeiros: number;
}
