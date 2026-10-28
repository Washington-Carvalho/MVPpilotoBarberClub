import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { hashSenha } from '../src/services/credenciais.js';

export function configurarAcessoDemo(senha) {
  if (typeof senha !== 'string' || senha.length < 12 || senha.length > 256) throw new Error('Defina DEMO_PASSWORD com 12 a 256 caracteres.');
  process.env.AUTH_SECRET = crypto.randomBytes(48).toString('hex');
  for (const papel of ['ADMIN', 'BARBEIRO', 'CLIENTE', 'RECEPCAO']) {
    process.env[`${papel}_EMAIL`] = `${papel.toLowerCase()}@demo.example.test`;
    process.env[`${papel}_PASSWORD_HASH`] = hashSenha(senha);
    delete process.env[`${papel}_PASSWORD`];
  }
  process.env.CATALOGO_ADMIN_EMAIL = process.env.ADMIN_EMAIL;
}

// Somente conexão criada por mongoIsolado. Nunca aceita URI, .env ou banco externo.
export async function dadosDemonstracao({ comAssinaturas = false } = {}) {
  if (mongoose.connection.host !== '127.0.0.1' || mongoose.connection.name !== 'fidelidade_test' ||
      await mongoose.connection.db.listCollections().hasNext()) throw new Error('A demonstração exige banco temporário vazio criado pelo runner.');
  const models = {};
  for (const nome of ['Plano', 'Assinatura', 'PeriodoAssinatura', 'ConsumoAssinatura', 'EventoAssinatura', 'ServicoUnidade', 'ProgramaFidelidade', 'MovimentoFidelidade', 'Agendamento', 'Cliente', 'Barbearia', 'Barbeiro', 'Servico', 'TravaAgenda', 'ReservaAgenda']) {
    models[nome] = (await import(`../src/models/${nome}.js`))[nome];
  }
  await Promise.all(Object.values(models).map(model => model.init()));
  const { Barbearia, Barbeiro, Cliente, Servico, Agendamento } = models;
  const gestor = { email: process.env.ADMIN_EMAIL, perfil: 'admin' };
  const unidades = [];
  for (const nome of ['Centro', 'Jardins', 'Sem movimento']) unidades.push(await Barbearia.create({ nome: `${nome} — DEMONSTRAÇÃO`, endereco: 'Rua fictícia', numero: '100', bairro: nome, cidade: 'São Paulo', estado: 'SP', adminEmail: gestor.email, recepcaoEmails: [process.env.RECEPCAO_EMAIL], diasFuncionamento: [0, 1, 2, 3, 4, 5, 6], horarioAbertura: '00:00', horarioFechamento: '23:59' }));
  const profissional = await Barbeiro.create({ nome: 'Carlos — DEMONSTRAÇÃO', email: process.env.BARBEIRO_EMAIL, barbearia: unidades[0]._id });
  await Barbeiro.create({ nome: 'Gestor — DEMONSTRAÇÃO', email: gestor.email, barbearia: unidades[0]._id });
  await Barbeiro.create({ nome: 'Ana — DEMONSTRAÇÃO', barbearia: unidades[1]._id });
  const cliente = await Cliente.create({ nome: 'João — DEMONSTRAÇÃO', telefone: '00000000000', email: process.env.CLIENTE_EMAIL, endereco: { cidade: 'São Paulo', bairro: 'Centro', estado: 'SP' } });
  const servico = await Servico.create({ nome: 'Corte — DEMONSTRAÇÃO', preco: 35, duracao: 30 });
  const { configurarPrograma, registrarMovimento, saldoFidelidade } = await import('../src/services/fidelidade.js');
  await configurarPrograma(gestor, String(unidades[0]._id), { versao: 0, ativo: true, nome: 'Fidelidade — DEMONSTRAÇÃO', pontosPorAtendimento: 1, pontosParaRecompensa: 3, beneficio: 'Benefício fictício para apresentação', assinaturaGeraPontos: true });
  const { vincularServico, salvarPlano } = await import('../src/services/planos.js');
  await vincularServico(gestor, String(unidades[0]._id), { servico: String(servico._id) });
  const plano = await salvarPlano(gestor, String(unidades[0]._id), { versao: 0, nome: 'Essencial — DEMONSTRAÇÃO', descricao: 'Dois serviços por período. Sem cobrança real.', precoCentavos: 6000, ativo: true, beneficios: [{ servico: String(servico._id), quantidade: 2 }] });
  const { mudarStatus } = await import('../src/services/operacoesAgenda.js');
  const passado = Date.now() - 10 * 3600000;
  for (let i = 0; i < 5; i++) {
    const dataHora = new Date(passado + i * 3600000);
    const a = await Agendamento.create({ cliente: cliente._id, barbeiro: profissional._id, barbearia: unidades[0]._id, servico: servico._id, dataHora, fimHora: new Date(+dataHora + 1800000), duracaoMinutos: 30, precoRegistrado: 35, timezone: unidades[0].timezone });
    await mudarStatus({ usuario: gestor, id: String(a._id), status: 'em_atendimento' });
    await mudarStatus({ usuario: gestor, id: String(a._id), status: 'concluido' });
  }
  const saldo = await saldoFidelidade(cliente._id, unidades[0]._id);
  await registrarMovimento(gestor, String(unidades[0]._id), { cliente: String(cliente._id), versaoSaldo: saldo.versaoSaldo, programaVersao: 1 }, 'resgate');
  const pronto = await Agendamento.create({ cliente: cliente._id, barbeiro: profissional._id, barbearia: unidades[0]._id, servico: servico._id, dataHora: new Date(Date.now() - 60000), fimHora: new Date(Date.now() + 1740000), duracaoMinutos: 30, precoRegistrado: 35, timezone: unidades[0].timezone, status: 'confirmado' });
  await Agendamento.create({ cliente: cliente._id, barbeiro: profissional._id, servico: servico._id, dataHora: new Date(passado - 3600000), status: 'cancelado' });
  if (comAssinaturas) {
    const { solicitarAssinatura } = await import('../src/services/planos.js');
    const { confirmarPagamentoManual } = await import('../src/services/assinaturas.js');
    const { partesLocais } = await import('../src/services/tempoAgenda.js');
    for (const [nome, pago] of [['Carla', true], ['Pedro', false]]) {
      const email = `${nome.toLowerCase()}@demo.example.test`;
      await Cliente.create({ nome: `${nome} — DEMONSTRAÇÃO`, telefone: '00000000000', email });
      const assinatura = await solicitarAssinatura({ perfil: 'cliente', email }, String(unidades[0]._id), { plano: String(plano.plano), versao: plano.versao, referencia: crypto.randomUUID() });
      if (pago) await confirmarPagamentoManual(gestor, String(unidades[0]._id), String(assinatura._id), {
        referencia: crypto.randomUUID(), valorCentavos: 6000, metodo: 'dinheiro', dataPagamento: new Date().toISOString(),
        inicio: partesLocais(new Date(), unidades[0].timezone).data, revisao: assinatura.revisao
      });
    }
  }
  return { unidades, profissional, cliente, servico, plano, pronto };
}
