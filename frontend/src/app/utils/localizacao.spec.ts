import { BarbeariaPublica } from '../models/catalogo.model';
import { distanciaKm, enderecoBarbearia, pesquisarBarbearias } from './localizacao';

const unidade = (id: string, nome: string, cidade: string, bairro: string, latitude: number | null = null, longitude: number | null = null): BarbeariaPublica => ({
  _id: id, nome, cidade, bairro, latitude, longitude, estado: 'SP', endereco: 'Rua A, 10', numero: '10', complemento: '', cep: '', descricao: '', telefone: '', horarioAbertura: '09:00', horarioFechamento: '18:00', diasFuncionamento: [1], timezone: 'America/Sao_Paulo', quantidadeBarbeiros: 2
});
const unidades = [unidade('a', 'Alfa', 'Campinas', 'Centro'), unidade('b', 'Bravo', 'São Paulo', 'Santana'), unidade('c', 'Charlie', 'São Paulo', 'Centro')];
const ids = (busca = '', endereco = {}) => pesquisarBarbearias(unidades, busca, endereco).map(r => r.unidade._id);

describe('Pesquisa e localização', () => {
  it('busca por nome, bairro e cidade, normalizando acentos, caixa e espaços', () => {
    expect(ids(' ALFA ')).toEqual(['a']);
    expect(ids('SAO   PAULO')).toEqual(['b', 'c']);
    expect(ids('santana')).toEqual(['b']);
    expect(ids('centro sao paulo')).toEqual(['c']);
  });
  it('sem resultado e limpar busca mantêm ordenação estável sem endereço', () => {
    expect(ids('inexistente')).toEqual([]);
    expect(ids('')).toEqual(['a', 'b', 'c']);
    expect(ids('  ')).toEqual(['a', 'b', 'c']);
  });
  it('prioriza bairro dentro da mesma cidade, depois cidade, depois demais', () => {
    expect(ids('', { cidade: 'Sao Paulo', bairro: 'Centro' })).toEqual(['c', 'b', 'a']);
    expect(ids('', { cidade: 'São Paulo' })).toEqual(['b', 'c', 'a']);
    expect(ids('', { bairro: 'Santana' })).toEqual(['a', 'b', 'c']);
    expect(ids('', { cidade: 'São Paulo', estado: 'PR' })).toEqual(['a', 'b', 'c']);
  });
  it('não inventa distância na ausência de coordenadas válidas', () => {
    expect(distanciaKm(undefined, unidades[0])).toBeNull();
    expect(distanciaKm({ latitude: 0, longitude: 0 }, unidades[0])).toBeNull();
    expect(distanciaKm({ latitude: 91, longitude: 0 }, { latitude: 0, longitude: 0 })).toBeNull();
    expect(distanciaKm({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: NaN })).toBeNull();
  });
  it('Haversine calcula arco conhecido e aceita coordenadas zero', () => {
    expect(distanciaKm({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 1 })).toBeCloseTo(111.195, 2);
    expect(distanciaKm({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 0 })).toBe(0);
  });
  it('ordena coordenadas conhecidas por distância e usa fallback nas restantes', () => {
    const lista = [unidade('longe', 'A', 'Outra', '', 0, 2), unidade('sem', 'B', 'São Paulo', 'Centro'), unidade('perto', 'C', 'Outra', '', 0, 1)];
    expect(pesquisarBarbearias(lista, '', { latitude: 0, longitude: 0, cidade: 'São Paulo' }).map(r => r.unidade._id)).toEqual(['perto', 'longe', 'sem']);
  });
  it('não duplica número já presente no endereço legado', () => {
    expect(enderecoBarbearia(unidades[0])).toBe('Rua A, 10, Centro, Campinas / SP');
    expect(enderecoBarbearia({ ...unidades[0], endereco: 'Rua A' })).toBe('Rua A, 10, Centro, Campinas / SP');
  });
});
