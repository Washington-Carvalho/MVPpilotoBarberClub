import 'dotenv/config';
import mongoose from 'mongoose';
import { conectarBanco } from '../src/config/database.js';
import { Barbearia } from '../src/models/Barbearia.js';
import { Barbeiro } from '../src/models/Barbeiro.js';

const unidades = [
  { nome: 'Barber Club Centro', descricao: 'Unidade central para testes do TCC.', telefone: '(11) 3333-1001', endereco: 'Rua das Palmeiras, 120', bairro: 'Centro', cidade: 'São Paulo', adminEmail: (process.env.ADMIN_EMAIL || 'admin@barberclub.com').trim().toLowerCase(), recepcaoEmails: [(process.env.RECEPCAO_EMAIL || 'recepcao@barberclub.com').trim().toLowerCase()], ativo: true },
  { nome: 'Barber Club Norte', descricao: 'Unidade da zona norte para testes do TCC.', telefone: '(11) 3333-1002', endereco: 'Avenida Nova, 845', bairro: 'Santana', cidade: 'São Paulo', adminEmail: 'admin.norte@barberclub.test', ativo: true },
  { nome: 'Barber Club Sul', descricao: 'Unidade da zona sul para testes do TCC.', telefone: '(11) 3333-1003', endereco: 'Rua do Bosque, 310', bairro: 'Santo Amaro', cidade: 'São Paulo', adminEmail: 'admin.sul@barberclub.test', ativo: true }
];

const novosPorUnidade = [
  [
    { nome: 'Carlos Mendes', email: 'carlos.mendes@barberclub.test', telefone: '(11) 90000-1001', especialidades: 'Corte clássico e barba' },
    { nome: 'Rafael Lima', email: 'rafael.lima@barberclub.test', telefone: '(11) 90000-1002', especialidades: 'Degradê e acabamento' }
  ],
  [
    { nome: 'Lucas Rocha', email: 'lucas.rocha@barberclub.test', telefone: '(11) 90000-2001', especialidades: 'Barba e corte social' },
    { nome: 'Diego Alves', email: 'diego.alves@barberclub.test', telefone: '(11) 90000-2002', especialidades: 'Cortes modernos' },
    { nome: 'Marcos Silva', email: 'marcos.silva@barberclub.test', telefone: '(11) 90000-2003', especialidades: 'Navalhado e barba' },
    { nome: 'Felipe Costa', email: 'felipe.costa@barberclub.test', telefone: '(11) 90000-2004', especialidades: 'Corte infantil e social' }
  ],
  [
    { nome: 'Bruno Santos', email: 'bruno.santos@barberclub.test', telefone: '(11) 90000-3001', especialidades: 'Degradê e pigmentação' },
    { nome: 'Gustavo Nunes', email: 'gustavo.nunes@barberclub.test', telefone: '(11) 90000-3002', especialidades: 'Corte clássico' },
    { nome: 'André Ribeiro', email: 'andre.ribeiro@barberclub.test', telefone: '(11) 90000-3003', especialidades: 'Barba e acabamento' },
    { nome: 'Matheus Vieira', email: 'matheus.vieira@barberclub.test', telefone: '(11) 90000-3004', especialidades: 'Cortes modernos e infantil' }
  ]
];

async function executar() {
  await conectarBanco();
  const salvas = [];
  for (const unidade of unidades) {
    salvas.push(await Barbearia.findOneAndUpdate(
      { nome: unidade.nome },
      { $setOnInsert: { ...unidade, createdAt: new Date(), updatedAt: new Date() } },
      { upsert: true, returnDocument: 'after', runValidators: true, timestamps: false }
    ));
  }

  for (let indice = 0; indice < novosPorUnidade.length; indice += 1) {
    for (const profissional of novosPorUnidade[indice]) {
      await Barbeiro.findOneAndUpdate(
        { email: profissional.email },
        { $setOnInsert: { ...profissional, barbearia: salvas[indice]._id, ativo: true, createdAt: new Date(), updatedAt: new Date() } },
        { upsert: true, returnDocument: 'after', runValidators: true, timestamps: false }
      );
    }
  }

  const resumo = await Barbearia.aggregate([
    { $sort: { nome: 1 } },
    { $lookup: { from: 'barbeiros', localField: '_id', foreignField: 'barbearia', as: 'equipe' } },
    { $project: { _id: 0, nome: 1, barbeiros: { $size: '$equipe' } } }
  ]);
  console.table(resumo);
  console.log(`Total de barbeiros: ${await Barbeiro.countDocuments()}`);
}

executar()
  .catch((erro) => { console.error('Falha ao criar dados de teste:', erro.message); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
