import { Barbearia } from '../models/Barbearia.js';
import { Barbeiro } from '../models/Barbeiro.js';

export function filtroUnidades(usuario) {
  const email = typeof usuario?.email === 'string' ? usuario.email.trim().toLowerCase() : '';
  if (!email) return { _id: { $in: [] } };
  if (usuario.perfil === 'admin') return { adminEmail: email };
  if (usuario.perfil === 'recepcao') return { recepcaoEmails: email };
  return { _id: { $in: [] } };
}

export async function idsUnidades(usuario) {
  return Barbearia.distinct('_id', filtroUnidades(usuario));
}

export async function filtroEquipe(usuario) {
  return { barbearia: { $in: await idsUnidades(usuario) } };
}

// O perfil profissional é vinculado à mesma identidade autenticada, sem outra conta.
// Não escolhemos arbitrariamente entre registros legados com e-mail duplicado.
export async function profissionalDaSessao(usuario) {
  if (!['admin', 'barbeiro'].includes(usuario?.perfil)) return null;
  const profissionais = await Barbeiro.find({ email: usuario.email, ativo: true }).limit(2);
  if (profissionais.length !== 1 || !profissionais[0].barbearia) return null;
  const profissional = profissionais[0];
  const filtro = { _id: profissional.barbearia, ativo: true };
  if (usuario.perfil === 'admin') Object.assign(filtro, filtroUnidades(usuario));
  return await Barbearia.exists(filtro) ? profissional : null;
}
