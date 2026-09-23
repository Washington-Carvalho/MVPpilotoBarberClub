import { BarbeariaPublica } from '../models/catalogo.model';
import { Endereco } from '../models/endereco.model';

type Coordenadas = { latitude?: number | null; longitude?: number | null };
export function normalizarTexto(texto: string | null | undefined): string {
  return (texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim().replace(/\s+/g, ' ');
}

export function coordenadasValidas(local: Coordenadas | null | undefined): local is { latitude: number; longitude: number } {
  return !!local && typeof local.latitude === 'number' && Number.isFinite(local.latitude) && Math.abs(local.latitude) <= 90
    && typeof local.longitude === 'number' && Number.isFinite(local.longitude) && Math.abs(local.longitude) <= 180;
}

export function distanciaKm(origem: Coordenadas | undefined, destino: Coordenadas): number | null {
  if (!coordenadasValidas(origem) || !coordenadasValidas(destino)) return null;
  const rad = (graus: number) => graus * Math.PI / 180;
  const a = Math.sin(rad(destino.latitude - origem.latitude) / 2) ** 2
    + Math.cos(rad(origem.latitude)) * Math.cos(rad(destino.latitude)) * Math.sin(rad(destino.longitude - origem.longitude) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, a))));
}

export function prioridadeEndereco(cliente: Partial<Endereco> | undefined, unidade: BarbeariaPublica): number {
  const cidade = normalizarTexto(cliente?.cidade);
  const mesmoEstado = !cliente?.estado || !unidade.estado || normalizarTexto(cliente.estado) === normalizarTexto(unidade.estado);
  if (!cidade || cidade !== normalizarTexto(unidade.cidade) || !mesmoEstado) return 2;
  const bairro = normalizarTexto(cliente?.bairro);
  return bairro && bairro === normalizarTexto(unidade.bairro) ? 0 : 1;
}

export interface ResultadoBarbearia { unidade: BarbeariaPublica; distancia: number | null; prioridade: number; }

export function pesquisarBarbearias(unidades: BarbeariaPublica[], busca: string, endereco?: Partial<Endereco>): ResultadoBarbearia[] {
  const termos = normalizarTexto(busca).split(' ').filter(Boolean);
  return unidades.filter(u => termos.every(t => normalizarTexto(`${u.nome} ${u.cidade} ${u.bairro}`).includes(t)))
    .map(unidade => ({ unidade, distancia: distanciaKm(endereco, unidade), prioridade: prioridadeEndereco(endereco, unidade) }))
    .sort((a, b) => {
      if (!termos.length) {
        if (a.distancia !== null && b.distancia !== null && a.distancia !== b.distancia) return a.distancia - b.distancia;
        if ((a.distancia !== null) !== (b.distancia !== null)) return a.distancia !== null ? -1 : 1;
        if (a.prioridade !== b.prioridade) return a.prioridade - b.prioridade;
      }
      return a.unidade.nome.localeCompare(b.unidade.nome, 'pt-BR') || a.unidade._id.localeCompare(b.unidade._id);
    });
}

export function enderecoBarbearia(u: BarbeariaPublica): string {
  const base = (u.endereco ?? '').trim();
  const numero = (u.numero ?? '').trim();
  const jaIncluiNumero = numero && (base === numero || base.endsWith(`, ${numero}`) || base.endsWith(` ${numero}`));
  return [base, numero && !jaIncluiNumero ? numero : '', u.complemento, u.bairro,
    [u.cidade, u.estado].filter(Boolean).join(' / '), u.cep ? `CEP ${u.cep}` : ''].filter(Boolean).join(', ');
}

export function resumoExpediente(u: BarbeariaPublica): string {
  const nomes = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  const dias = (u.diasFuncionamento ?? []).filter(d => Number.isInteger(d) && d >= 0 && d <= 6).map(d => nomes[d]).join(', ');
  return [dias, u.horarioAbertura && u.horarioFechamento ? `${u.horarioAbertura}–${u.horarioFechamento}` : ''].filter(Boolean).join(' · ');
}
