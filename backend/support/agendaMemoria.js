// Fixture de persistência isolada. Não conecta ao MongoDB.
import mongoose from 'mongoose';
import { Agendamento } from '../src/models/Agendamento.js';
import { ReservaAgenda } from '../src/models/ReservaAgenda.js';
import { TravaAgenda } from '../src/models/TravaAgenda.js';
import { Barbeiro } from '../src/models/Barbeiro.js';
import { Barbearia } from '../src/models/Barbearia.js';
import { Cliente } from '../src/models/Cliente.js';
import { Servico } from '../src/models/Servico.js';
import { ProgramaFidelidade } from '../src/models/ProgramaFidelidade.js';

export const id = () => new mongoose.Types.ObjectId();
const igual = (a, b) => String(a) === String(b);
function corresponde(item, filtro) {
  return Object.entries(filtro).every(([campo, valor]) => {
    if (campo === '$or') return valor.some(f => corresponde(item, f));
    if (campo === '$and') return valor.every(f => corresponde(item, f));
    if (valor === null) return item[campo] == null;
    if (valor && typeof valor === 'object' && !(valor instanceof Date) && !valor._bsontype) {
      return Object.entries(valor).every(([op, alvo]) => {
        if (op === '$in') return alvo.some(v => igual(item[campo], v));
        if (op === '$nin') return !alvo.some(v => igual(item[campo], v));
        if (op === '$ne') return !igual(item[campo], alvo);
        if (op === '$lt') return new Date(item[campo]) < new Date(alvo);
        if (op === '$gt') return new Date(item[campo]) > new Date(alvo);
        if (op === '$exists') return (item[campo] !== undefined) === alvo;
        throw new Error(`Operador não suportado pela fixture: ${op}`);
      });
    }
    return igual(item[campo], valor);
  });
}
const query = valor => ({ select: async () => valor, then: (resolve, reject) => Promise.resolve(valor).then(resolve, reject) });

export function simularAgenda(t) {
  const cliente = id(), outroCliente = id(), unidade = id(), outraUnidade = id(), profissional = id(), outroProfissional = id(), servico = id();
  const usuario = { perfil: 'cliente', email: 'cliente@example.test' };
  const unidades = new Map([unidade, outraUnidade].map(_id => [String(_id), { _id, ativo: true, horarioAbertura: '08:00', horarioFechamento: '18:00', diasFuncionamento: [1, 2, 3, 4, 5, 6], timezone: 'America/Sao_Paulo' }]));
  const profissionais = new Map([[String(profissional), { _id: profissional, barbearia: unidade }], [String(outroProfissional), { _id: outroProfissional, barbearia: outraUnidade }]]);
  const agendas = new Map(), reservas = [], travas = new Map();
  const config = { falharEscrita: false, falharDepoisDeGravar: false, falharCompensacao: false };
  const cadastroServico = { _id: servico, duracao: 30, preco: 35 };
  let revisao = Date.now();
  const documento = dados => {
    const d = new Agendamento(dados);
    d.populate = async () => d;
    return d;
  };
  const salvar = async dados => {
    if (config.falharEscrita) throw new Error('Falha isolada antes de gravar');
    const doc = documento({ ...dados, updatedAt: new Date(++revisao) });
    await doc.validate();
    agendas.set(String(doc._id), doc.toObject());
    if (config.falharDepoisDeGravar) throw new Error('Resposta de gravação perdida');
    return doc;
  };
  t.mock.method(TravaAgenda, 'create', async dados => {
    if (travas.has(dados._id)) throw Object.assign(new Error('Duplicado'), { code: 11000 });
    travas.set(dados._id, dados); return dados;
  });
  t.mock.method(TravaAgenda, 'deleteOne', async filtro => {
    if (travas.get(filtro._id)?.operacao === filtro.operacao) travas.delete(filtro._id);
  });
  t.mock.method(Barbearia, 'findOne', filtro => query(unidades.get(String(filtro._id)) ?? null));
  t.mock.method(Barbearia, 'exists', async () => ({ _id: unidade }));
  t.mock.method(Barbeiro, 'findOne', filtro => query(profissionais.get(String(filtro._id)) ?? null));
  t.mock.method(Cliente, 'findOne', async () => ({ _id: cliente }));
  t.mock.method(Cliente, 'exists', async () => ({ _id: cliente }));
  t.mock.method(Servico, 'findOne', async () => cadastroServico);
  t.mock.method(Agendamento, 'findById', chave => query(agendas.has(String(chave)) ? documento(agendas.get(String(chave))) : null));
  t.mock.method(Agendamento, 'find', filtro => ({ populate: async () => [...agendas.values()].filter(x => corresponde(x, filtro)).map(x => ({ ...x, servico: cadastroServico })) }));
  t.mock.method(Agendamento, 'create', salvar);
  t.mock.method(ProgramaFidelidade, 'findOne', () => ({ sort: async () => null }));
  t.mock.method(Agendamento, 'updateOne', async (filtro, dados) => {
    const item = agendas.get(String(filtro._id));
    if (item?.fidelidade?.estado !== filtro['fidelidade.estado']) return { modifiedCount: 0 };
    item.fidelidade.estado = dados.$set['fidelidade.estado'];
    return { modifiedCount: 1 };
  });
  t.mock.method(Agendamento, 'findOneAndUpdate', async (filtro, dados) => {
    const original = agendas.get(String(filtro._id));
    if (!original || !corresponde(original, filtro)) return null;
    return salvar({ ...original, ...dados.$set, historico: [...(original.historico ?? []), ...(dados.$push?.historico ? [dados.$push.historico] : [])] });
  });
  t.mock.method(ReservaAgenda, 'find', filtro => query(reservas.filter(x => corresponde(x, filtro))));
  t.mock.method(ReservaAgenda, 'insertMany', async novos => {
    for (const novo of novos) {
      if (reservas.some(x => igual(x.barbeiro, novo.barbeiro) && igual(x.minuto, novo.minuto))) throw Object.assign(new Error('Reserva duplicada'), { code: 11000 });
      reservas.push(novo);
    }
  });
  t.mock.method(ReservaAgenda, 'deleteMany', async filtro => {
    if (config.falharCompensacao) throw new Error('Limpeza indisponível');
    for (let i = reservas.length - 1; i >= 0; i--) if (corresponde(reservas[i], filtro)) reservas.splice(i, 1);
  });
  const body = (dataHora = '2099-05-11T13:00:00.000Z') => ({ barbearia: String(unidade), barbeiro: String(profissional), servico: String(servico), dataHora });
  return { cliente, outroCliente, unidade, outraUnidade, profissional, outroProfissional, servico, usuario, unidades, cadastroServico, agendas, reservas, travas, config, body };
}
