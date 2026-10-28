import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import crypto from 'node:crypto';
import { once } from 'node:events';
import { mongoIsolado } from '../../support/mongoIsolado.js';
import { consultarDashboard, periodoDashboard } from './dashboard.js';
import { Barbearia } from '../models/Barbearia.js';
import { Agendamento } from '../models/Agendamento.js';
import { Assinatura } from '../models/Assinatura.js';
import { PeriodoAssinatura } from '../models/PeriodoAssinatura.js';
import { MovimentoFidelidade } from '../models/MovimentoFidelidade.js';
const agora = new Date('2026-03-01T03:30:00Z');
const gestor = { perfil: 'admin', email: 'gestor9@example.test' };
const oid = () => new mongoose.Types.ObjectId();
for (const [periodo, inicio, fim] of [['hoje','2026-03-01','2026-03-01'],['7dias','2026-02-23','2026-03-01'],['30dias','2026-01-31','2026-03-01'],['mes','2026-03-01','2026-03-01']]) {
  test(`período ${periodo} respeita virada do mês`, () => {
    const p = periodoDashboard({periodo}, 'America/Sao_Paulo', agora); assert.equal(p.inicio,inicio); assert.equal(p.fim,fim);
  });
}
test('dia DST tem intervalo real de 23 horas', () => {
  const p = periodoDashboard({periodo:'personalizado',inicio:'2026-03-08',fim:'2026-03-08'}, 'America/New_York', agora);
  assert.equal(p.fimUTC-p.inicioUTC,23*3600000);
});

test('dashboard HTTP e agregações em MongoDB isolado', async t => {
  await mongoIsolado(t);
  const models = [Barbearia,Agendamento,Assinatura,PeriodoAssinatura,MovimentoFidelidade];
  await Promise.all(models.map(m=>m.init()));
  const u=oid(), v=oid(), alheia=oid(), vazia=oid(), c=oid(), c2=oid();
  await Barbearia.collection.insertMany([
    {_id:u,nome:'Centro',adminEmail:gestor.email,timezone:'America/Sao_Paulo'},
    {_id:v,nome:'Manaus',adminEmail:gestor.email,timezone:'America/Manaus'},
    {_id:vazia,nome:'Vazia',adminEmail:gestor.email,timezone:'America/Sao_Paulo'},
    {_id:alheia,nome:'Alheia',adminEmail:'outro@example.test',timezone:'America/Sao_Paulo'}
  ]);
  const remarcado=oid();
  await Agendamento.collection.insertMany([
    ...['agendado','confirmado','em_atendimento','cancelado','concluido'].map(status=>({_id:oid(),barbearia:u,cliente:c,status,dataHora:new Date('2026-03-01T03:00:00Z')})),
    {_id:remarcado,barbearia:u,cliente:c,status:'concluido',dataHora:new Date('2026-03-01T12:00:00Z'),historico:[{acao:'remarcado',dataAnterior:new Date('2026-02-28T15:00:00Z')}]},
    {_id:oid(),barbearia:v,cliente:c,status:'concluido',dataHora:new Date('2026-03-01T03:00:00Z')},
    {_id:oid(),barbearia:u,cliente:c2,status:'cancelado',dataHora:new Date('2026-03-01T15:00:00Z')},
    {_id:oid(),barbearia:u,cliente:c2,status:'concluido',dataHora:new Date('2026-03-02T03:00:00Z')},
    {_id:oid(),barbearia:u,cliente:c2,status:'concluido',dataHora:new Date('2026-03-01T02:59:59Z')},
    {_id:oid(),cliente:c2,status:'concluido',dataHora:new Date('2026-03-01T12:00:00Z')},
    {_id:oid(),barbearia:alheia,cliente:c2,status:'concluido',dataHora:new Date('2026-03-01T12:00:00Z')}
  ]);
  const ativa=oid(), expirada=oid(), pendente=oid(), suspensa=oid();
  await Assinatura.collection.insertMany([ativa,expirada,pendente,suspensa].map((id,i)=>({_id:id,barbearia:u,cliente:oid(),referencia:String(id),status:['ativa','ativa','pendente','suspensa'][i]})));
  await PeriodoAssinatura.collection.insertMany([
    {_id:oid(),assinatura:ativa,barbearia:u,inicio:new Date('2026-02-01'),fim:new Date('2026-04-01'),aplicado:true,pagamento:{referencia:'p1'}},
    {_id:oid(),assinatura:expirada,barbearia:u,inicio:new Date('2026-01-01'),fim:new Date('2026-02-01'),aplicado:true,pagamento:{referencia:'p2'}},
    {_id:oid(),assinatura:suspensa,barbearia:u,inicio:new Date('2026-02-01'),fim:new Date('2026-04-01'),aplicado:true,pagamento:{referencia:'p3'}}
  ]);
  await MovimentoFidelidade.collection.insertMany([
    {_id:oid(),barbearia:u,cliente:c,tipo:'resgate',referencia:'r9',data:new Date('2026-03-01T12:00:00Z'),pontos:-10},
    {_id:oid(),barbearia:u,cliente:c,tipo:'credito',referencia:'c9',agendamento:oid(),data:new Date('2026-03-01T12:00:00Z'),pontos:1},
    {_id:oid(),barbearia:alheia,cliente:c,tipo:'resgate',referencia:'alheio',data:new Date('2026-03-01T12:00:00Z'),pontos:-10}
  ]);
  const consultar = (query={}) => consultarDashboard(gestor,{periodo:'hoje',...query},agora);
  await t.test('conta status sem confundir confirmado e iniciado; cancelado não conta cliente',async()=>{
    const d=await consultar({unidade:String(u)}); assert.deepEqual(d.agendamentos,{total:7,porStatus:{agendado:1,confirmado:1,em_atendimento:1,concluido:2,cancelado:2}}); assert.equal(d.clientesAtendidos,1);
  });
  await t.test('remarcação é um documento; legado sem unidade é excluído e conclusão sem timestamp conta',async()=>{
    const d=await consultar({unidade:String(u)}); assert.deepEqual(d.concluidosPorDia,[{data:'2026-03-01',total:2}]);
  });
  await t.test('consolidado deduplica cliente e usa calendário local de cada unidade',async()=>{
    const d=await consultar(); assert.equal(d.agendamentos.total,8); assert.equal(d.clientesAtendidos,1); assert.deepEqual(d.concluidosPorDia,[{data:'2026-02-28',total:1},{data:'2026-03-01',total:2}]);
  });
  await t.test('ativas exigem período vigente; pendentes são atuais',async()=>{
    const d=await consultar({unidade:String(u)}); assert.deepEqual(d.assinaturas,{ativas:1,pendentes:1});
    const antigo=await consultar({periodo:'personalizado',inicio:'2020-01-01',fim:'2020-01-02'}); assert.deepEqual(antigo.assinaturas,d.assinaturas);
  });
  await t.test('resgate efetivo não é crédito e referência duplicada é recusada',async()=>{
    await assert.rejects(MovimentoFidelidade.collection.insertOne({barbearia:u,tipo:'resgate',referencia:'r9'}),{code:11000}); assert.equal((await consultar()).recompensasResgatadas,1);
  });
  await t.test('unidade vazia retorna zeros e série completa',async()=>{
    const d=await consultar({unidade:String(vazia),periodo:'7dias'}); assert.equal(d.agendamentos.total,0); assert.equal(d.concluidosPorDia.length,7);
  });
  await t.test('gestor sem unidades recebe resultado vazio',async()=>{const d=await consultarDashboard({...gestor,email:'sem@example.test'},{},agora); assert.equal(d.unidades.length,0); assert.equal(d.agendamentos.total,0);});
  await t.test('consultar não modifica documentos nem retorna identidade de cliente',async()=>{
    const antes=await Promise.all(models.map(m=>m.collection.find({}).toArray())); const d=await consultar();
    const depois=await Promise.all(models.map(m=>m.collection.find({}).toArray())); assert.deepEqual(depois,antes); assert.equal(JSON.stringify(d).includes(String(c)),false);
  });
  process.env.AUTH_SECRET=crypto.randomBytes(32).toString('hex');
  const {default:app}=await import('../app.js');
  const server=app.listen(0,'127.0.0.1'); await once(server,'listening'); t.after(()=>new Promise(resolve=>server.close(resolve)));
  const token=perfil=>{const p=Buffer.from(JSON.stringify({...gestor,perfil,exp:Date.now()+60000})).toString('base64url');return `${p}.${crypto.createHmac('sha256',process.env.AUTH_SECRET).update(p).digest('base64url')}`;};
  const request=(query='',perfil='admin')=>fetch(`http://127.0.0.1:${server.address().port}/api/dashboard${query}`,{headers:perfil?{authorization:`Bearer ${token(perfil)}`}:{}});
  for(const [perfil,code] of [[null,401],['cliente',403],['barbeiro',403],['recepcao',403],['admin',200]]) await t.test(`HTTP perfil ${perfil}`,async()=>assert.equal((await request('',perfil)).status,code));
  for(const [query,code] of [[`?unidade=${u}`,200],[`?unidade=${alheia}`,404],['?unidade=todas',200],['?unidade=invalida',400],['?periodo=ano',400],['?periodo=personalizado&inicio=2026-01-01&fim=2026-12-31',400],['?periodo=personalizado&inicio=2026-02-30&fim=2026-03-01',400],['?periodo=personalizado&inicio=2026-03-02&fim=2026-03-01',400],['?cliente=alheio',400],['?unidade[$ne]=x',400]]) await t.test(`HTTP valida ${query}`,async()=>assert.equal((await request(query)).status,code));
});
