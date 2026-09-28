# Etapa 4 — Agendamento multiunidade

## Objetivo e escopo

O portal existente passa a agendar na sequência **Barbearia → Serviço global → Profissional → Data → Horário → Confirmação**. Reutiliza Angular, PortalService, autenticação, catálogo real, models Mongoose e reservas de agenda. Nenhuma dependência foi adicionada. Não foram implementadas as etapas 5–12.

O trabalho partiu de `d950784`, na branch `main`. Uma alteração preexistente em `frontend/angular.json` (preferência de analytics do CLI) foi preservada e excluída dos commits desta etapa.

## Arquitetura e explicação para o TCC

1. O Angular obtém as barbearias pelo catálogo autenticado já existente, que consulta apenas documentos ativos no MongoDB e devolve uma projeção pública.
2. O ID escolhido fica no FormControl `barbearia`, no signal `unidadeAtual` e no parâmetro da URL. `unidadeSelecionada` recupera os dados públicos correspondentes para o resumo.
3. O PortalService consulta a equipe por unidade. O backend valida o ID, confirma a unidade ativa e busca somente profissionais ativos cujo campo `barbearia` corresponde à unidade.
4. Serviços continuam globais. O componente habilita os campos seguintes conforme as escolhas anteriores e chama a consulta de horários com unidade, serviço, profissional e data.
5. Na confirmação, o servidor identifica o cliente pelo e-mail da sessão; não aceita outro cliente no corpo da requisição. O serviço `contextoAgendamento` verifica unidade ativa, profissional ativo e vínculo entre ambos.
6. O servidor deriva a unidade do cadastro do profissional e grava no Agendamento junto com cliente, serviço, horário, status e histórico existentes. As reservas por minuto continuam sendo realizadas pelo serviço anterior.
7. O filtro visual melhora a experiência, mas qualquer pessoa pode montar uma requisição fora da interface. Por isso a API rejeita a combinação de uma unidade com um profissional de outra.
8. Ao trocar de unidade, o Angular cancela consultas antigas e limpa profissional, data, horário e disponibilidade. Serviço global e observação podem continuar. Respostas atrasadas não restauram escolhas incompatíveis.
9. `/cliente?aba=agendar&barbearia=<id>` pré-seleciona somente uma unidade presente no catálogo ativo. ID inválido é removido com feedback. Sem ID, o cliente escolhe a unidade. O card “Agendar nesta unidade” usa esse mesmo portal.
10. A unificação completa de expediente, timezone, conflitos do cliente e concorrência permanece para a etapa 5.

## Banco e compatibilidade

`Agendamento.barbearia` é uma referência opcional (`ObjectId`, `ref: Barbearia`, default `null`). Novos agendamentos recebem a unidade validada; documentos antigos sem o campo continuam legíveis e válidos. Não houve migração, seed, backfill, criação de índice ou gravação de teste no MongoDB real.

A referência direta preserva o vínculo da unidade no agendamento mesmo se o profissional for transferido futuramente. Não é um snapshot do nome/endereço: esses dados continuam vindo do cadastro da unidade. Agendamentos antigos não recebem uma unidade histórica presumida. Ao iniciar outro agendamento a partir de um registro antigo sem unidade, o cliente precisa selecionar uma.

Consultas existentes e relatórios não passaram a exigir esse campo. A área do cliente popula a unidade com campos públicos; `null` é tratado pelo frontend. No cadastro administrativo de novos agendamentos, a unidade é derivada do profissional e verificada contra as unidades administradas. Alterações de profissional/data/serviço validam o contexto; trocar o profissional para outra unidade é rejeitado quando o agendamento já possui unidade, inclusive junto de cancelamento.

Não foi criado índice isolado em `barbearia` sem uma consulta que o justifique. Os índices existentes de agendamentos e a unicidade de ReservaAgenda por barbeiro/minuto foram mantidos.

## Endpoints

| Endpoint | Comportamento nesta etapa |
| --- | --- |
| `GET /api/portal/catalogo` | Reutilizado: unidades ativas e projeção pública. |
| `GET /api/portal/catalogo/:barbearia/barbeiros` | Novo, somente cliente autenticado: profissionais ativos da unidade; apenas ID, nome, especialidades e referência da unidade. |
| `GET /api/portal/cliente?visao=agendar` | Serviços globais; não carrega mais todos os profissionais. A propriedade legada `barbeiros` retorna vazia. |
| `GET /api/portal/cliente?visao=inicio\|agenda` | Mantém escopo do cliente e popula a unidade opcional sem campos administrativos. Home continua buscando apenas o próximo atendimento. |
| `GET /api/portal/cliente/horarios` | Recebe `barbearia`, `barbeiro`, `servico`, `data`; valida o contexto antes de consultar os horários existentes. |
| `POST /api/portal/cliente/agendamentos` | Exige contexto válido e cliente da sessão; grava unidade derivada e preserva reservas/histórico. |
| `POST /api/agendamentos` | Contrato administrativo preservado; unidade derivada do profissional, com autorização. |
| `PUT /api/agendamentos/:id` | Adaptação mínima para não gravar profissional incompatível com a unidade registrada. |

IDs malformados e combinações incompatíveis recebem 400; unidade inexistente/inativa recebe 404; perfil sem acesso recebe 403; ausência de sessão recebe 401. Conflito detectado na criação pelo portal recebe 409. Erros internos continuam passando pelo middleware de tratamento, sem stack trace no navegador.

## UX, acessibilidade e correção dos horários

O portal mantém o padrão visual anterior, agora com seis etapas, controles dependentes desabilitados, resumo contendo unidade/endereço/serviço/profissional/data/hora/duração/preço e estados de carregamento, falha com repetição e listas vazias. Uma unidade sem profissionais não permite concluir o formulário.

O teste visual encontrou um problema no CSS anterior: os rádios transparentes estavam posicionados absolutamente, sem um contêiner próprio, e herdavam largura de input de formulário. Sua área clicável podia alcançar outros horários.

A correção preserva o componente: cada label tem `position: relative`, e seu único rádio fica restrito a esse label com `inset: 0`, largura/altura de 100% e margem/padding zerados. O rádio continua dentro do label, mantendo associação nativa. `name="dataHora"` identifica explicitamente o grupo para navegação nativa por setas. O estilo `:focus-visible` desenha o contorno no horário visível. Os rádios não usam `display: none` nem `tabindex` negativo.

Foram verificados cliques sequenciais em 10:00, 10:30, 11:00, 10:30 e 10:00. Cada clique selecionou o valor esperado. A medição dos retângulos dos inputs confirmou que ficam dentro dos próprios labels e não se intersectam em 390, 768 e 1280 px. Tab saiu do grupo para observações, Shift+Tab retornou ao selecionado e seta direita mudou para o horário adjacente com foco visível. Não houve rolagem horizontal nessas larguras.

## Arquivos

Criados:

- `backend/src/services/contextoAgendamento.js` e `.test.js`;
- `backend/src/controllers/agendamentoPortalController.js` e `.test.js`;
- `backend/src/models/Agendamento.test.js`;
- `backend/src/routes/portalMultiunidade.test.js`;
- `backend/scripts/verificar-etapa4.js`;
- `frontend/src/app/pages/cliente-portal/cliente-portal.booking.spec.ts`;
- `docs/etapa-4.md`.

Alterados:

- `backend/src/models/Agendamento.js`;
- `backend/src/controllers/agendamentoController.js`;
- `backend/src/controllers/catalogoController.js` e `.test.js`;
- `backend/src/controllers/clientePortalController.js` e `.test.js`;
- `backend/src/controllers/portalController.js` (extração do fluxo de criação/horários, sem duplicá-lo);
- `backend/src/routes/portalRoutes.js`;
- `backend/src/middlewares/errorHandler.js`;
- `frontend/src/app/models/agendamento.model.ts`;
- `frontend/src/app/services/portal.service.ts`;
- `frontend/src/app/pages/cliente-portal/cliente-portal.page.ts`, `.html` e `.scss`;
- `README.md`.

Nenhum novo componente Angular foi necessário. O controller administrativo foi formatado para tornar a adaptação legível.

## Validações executadas

- Backend: **91 testes aprovados**, incluindo model legado, vínculo unidade/profissional, sessão própria, unidade/profissional inativos, reserva por duração, compensação de falha de gravação e regressões das etapas anteriores.
- HTTP real em servidor temporário, com models isolados por mocks e credenciais aleatórias efêmeras: login cliente/gestor/barbeiro; Home/Perfil/Agenda/Agendar; Minha Barbearia/equipe/painel; acesso sem sessão ou com perfil errado; requisição direta com unidade incompatível. Não conecta ao MongoDB.
- Frontend: **40 testes aprovados** em cinco arquivos; seleção direta/pré-selecionada/inválida, troca de unidade, respostas atrasadas, resets, resumo/payload, card da Home, Novo agendamento, loading/erro/vazio, horários adjacentes e regressões de endereço/busca/cópia.
- TypeScript: `tsconfig.app.json` e `tsconfig.spec.json` aprovados com `--noEmit`.
- Build Angular aprovado: **554,05 kB** iniciais, com aviso acima do orçamento de 500 kB já existente. O orçamento não foi ampliado nem a validação desativada.
- MongoDB real, somente leitura: 3 unidades ativas, 12 profissionais ativos com vínculo validado e documento antigo legível sem unidade. A verificação da etapa 3 também é preservada.
- Navegador: build real com API de QA temporária e isolada, fora do repositório. Home → Agendar, pesquisa/limpeza/cópia, troca de unidade, unidade vazia, seleção de horários, teclado e layouts mobile/tablet/desktop. Confirmar produziu “Agendamento confirmado” e a Agenda exibiu **01/10/2026, 10:30**, exatamente o escolhido. Esse atendimento existiu apenas na memória do servidor de QA, encerrado após o teste; não foi gravado no MongoDB.
- `git diff --check` e revisão seletiva dos arquivos versionados. Não há scripts de lint configurados nos manifests atuais.

Os testes isolados validam a criação usando os controllers e a validação Mongoose reais, com operações de persistência substituídas. Não equivalem a um teste de escrita integrado no MongoDB real.

## Como executar e testar manualmente

Com dependências instaladas e o `.env` local já configurado, execute em terminais separados:

```powershell
cd backend
npm run dev
```

```powershell
cd frontend
npm start
```

Abra `http://localhost:4200` e entre como cliente. A API usa a porta 3000 por padrão. Não é necessário executar seed ou migração.

1. Abra `/cliente?aba=agendar`: escolha uma unidade; Serviço deve habilitar antes de Profissional.
2. Escolha serviço, profissional da unidade, data e horário. Confira todos os campos no resumo.
3. Clique em horários adjacentes e observe a seleção e o resumo. Use Tab/Shift+Tab e setas no grupo.
4. Troque a unidade: serviço/observação podem permanecer, mas profissional/data/horário devem ser limpos.
5. Na Home, use “Agendar nesta unidade”. Confira o parâmetro `barbearia` e a pré-seleção.
6. Teste um ID inválido na URL: deve haver feedback, remoção do parâmetro e seleção vazia.
7. Teste unidade sem equipe e falhas de consulta: confirmação permanece desabilitada e há mensagem apropriada.
8. Em ambiente de desenvolvimento/teste, confirme uma reserva que realmente deseja manter. Requisições com profissional de outra unidade devem ser recusadas pela API, mesmo sem Angular.
9. Confira Home, Perfil/endereço, busca, copiar endereço, Agenda, Minha Barbearia/equipe e painel profissional com seus perfis existentes.

Para repetir as verificações automatizadas:

```powershell
cd backend
npm test
node scripts/verificar-etapa3.js
node scripts/verificar-etapa4.js
```

```powershell
cd frontend
npm test -- --watch=false
node node_modules/typescript/bin/tsc --noEmit -p tsconfig.app.json
node node_modules/typescript/bin/tsc --noEmit -p tsconfig.spec.json
npm run build
```

Os scripts de MongoDB desligam criação automática de collections/índices, não executam login/upsert e não imprimem credenciais nem dados pessoais. Precisam do banco local configurado e acessível.

## Limitações e preparação para a etapa 5

- A consulta mantém a faixa anterior de 09:00–18:00, intervalos de 30 minutos e antecedência de uma hora. O expediente real e o timezone cadastrados na unidade ainda não controlam essa geração. Não interpretar a etapa 4 como disponibilidade completa.
- Foram preservadas a comparação de intervalos por duração para barbeiro, as reservas por minuto e o índice único. Não foi acrescentada garantia nova de atomicidade entre alterações simultâneas em unidades/profissionais/agendamentos.
- Conflitos do cliente, unificação entre consulta e escrita, concorrência e remarcação completa pertencem à etapa 5. O botão legado “Reagendar” ainda abre um novo fluxo; não altera/cancela automaticamente o atendimento original.
- O isolamento completo dos endpoints administrativos legados de agenda (incluindo listagem, exclusão e mudanças somente de status) continua pendente da revisão prevista. Esta etapa valida o contexto multiunidade de novas reservas e alterações de contexto, sem declarar resolvida toda a autorização do sistema.
- Agendamentos antigos não têm unidade histórica preenchida; eventual backfill exigirá revisão explícita de vínculos.
- O aviso de tamanho do bundle permanece. Gestor atendendo, calendário mensal, pagamentos e relatórios não foram antecipados.

## Commits incrementais

- `877118f`: contexto opcional da unidade e validações compartilhadas.
- `c812c88`: consulta de profissionais ativos por unidade.
- `d6c4be6`: integração API/Angular do fluxo multiunidade.
- `4cda052`: atalho dos cards da Home e testes de navegação.
- `e5a76c8`: correção específica da área clicável dos horários e teste de seleção adjacente.
- A documentação e os testes HTTP/somente leitura são registrados separadamente. O relatório de entrega informa também o hash desse commit e o resultado do push.
