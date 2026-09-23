export interface Endereco {
  cep: string;
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  estado: string;
  latitude: number | null;
  longitude: number | null;
}

export const enderecoVazio = (): Endereco => ({
  cep: '', logradouro: '', numero: '', complemento: '', bairro: '', cidade: '', estado: '', latitude: null, longitude: null
});
