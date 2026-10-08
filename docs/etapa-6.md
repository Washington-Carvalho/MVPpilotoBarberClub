# Etapa 6 — Portal profissional e gestor-barbeiro

## Entrega e retomada

A implementação evolui a agenda existente. Não cria autenticação, coleção de histórico, segundo login ou infraestrutura externa. Nenhuma dependência foi adicionada. Nenhum seed, migration ou escrita de teste foi executado no MongoDB real.

O baseline da Etapa 5 foi confirmado antes da implementação: 131 testes backend, 56 frontend, TypeScript da aplicação e dos testes, build Angular aprovado. Na retomada da finalização, `main` estava dois commits à frente de `origin/main`: `9d2d21c` (vínculo explícito) e `a94b5a4` (agenda e transições). A interface, seus testes e a integração isolada estavam no working tree, sem edição parcial. Este documento ainda não existia. A alteração preexistente de analytics em `frontend/angular.json` foi preservada e excluída dos commits.

## Identidade, sessão e papéis

A sessão mantém um perfil principal: `admin`, `barbeiro`, `cliente` ou `recepcao`. O e-mail normalizado relaciona a identidade autenticada aos cadastros:

- `Cliente.email`: cliente.
- `Barbeiro.email`: identidade que opera o cadastro profissional.
- `Barbeiro.barbearia`: unidade do profissional.
- `Barbearia.adminEmail`: responsável administrativo.
- `Barbearia.recepcaoEmails`: autorização da recepção já existente.

O resolvedor `profissionalDaSessao`, de `autorizacaoUnidade.js`, já permitia reconhecer um administrador como profissional pelo mesmo e-mail. Ele foi reutilizado: exige exatamente um profissional ativo, uma unidade ativa e, para administrador, que essa unidade seja administrada pela sessão. Duplicidades legadas não são resolvidas arbitrariamente: o acesso pessoal é recusado.

Portanto, o gestor continua entrando com seu perfil `admin`. Sua capacidade profissional é derivada de um vínculo real validado no backend; não foi necessário criar outro usuário, senha, token ou lista de papéis no documento.

## Vínculo explícito do gestor

Na equipe, **Vincular minha identidade** permite ao gestor selecionar o cadastro profissional que representa a própria pessoa, após confirmação. O backend utiliza exclusivamente o e-mail da sessão; o corpo deve ser vazio. Valida profissional ativo, unidade ativa administrada pelo gestor, ausência de outra identidade no cadastro e ausência de outro cadastro com o mesmo e-mail. A atualização compara os campos consultados e é serializada pela trava de escrita existente.

O endpoint altera somente `Barbeiro.email`, sem criar outro registro. Quando a identidade já possui cadastro, deve-se reutilizá-lo. A equipe identifica **Gestor** e **Sua identidade profissional**. A opção **Minha Agenda** aparece para o gestor quando o vínculo é válido. Não há promoção automática de todos os gestores a barbeiros.

O catálogo continua consultando os profissionais ativos da unidade. Assim, um gestor com cadastro profissional participa normalmente da seleção, sem exceções nas regras de disponibilidade.

## Minha Agenda e consultas por data

`BarbeiroPortalPage` foi evoluída na rota existente `/profissional`. O Angular consulta a API autenticada; o backend resolve o profissional, delimita a unidade e consulta os próprios `Agendamentos` no MongoDB.

- Sem data, o servidor escolhe **hoje no timezone da unidade**.
- `data=AAAA-MM-DD` seleciona um dia civil, convertido para intervalo UTC `[início do dia, início do próximo dia)`.
- O cálculo reutiliza as funções de timezone da Etapa 5. Considera dias de 23/25 horas e avanço de relógio à meia-noite; não assume dias UTC de 24 horas.
- Os resultados são ordenados por `dataHora` e `_id`, de forma crescente.
- Paginação padrão de 20 itens, máximo 50; consulta um item adicional para informar `temProxima`. Não carrega todo o histórico.
- Datas anteriores usam o mesmo endpoint limitado. Setas anterior/seguinte e **Hoje** reiniciam a paginação; consultas anteriores são canceladas na troca de data.
- **Próximo atendimento** é uma consulta separada com `limit(1)`, apenas `agendado`/`confirmado` a partir do instante atual. Pode estar em outra data, explicitamente exibida. Um botão abre essa data na lista diária.
- O atendimento em andamento é consultado separadamente, também com `limit(1)`, para não desaparecer do resumo quando outra data é consultada.

A lista diária não mistura atendimentos de outros dias. Os dois resumos acima têm escopo próprio e identificado. Os índices de agenda já existentes foram mantidos.

## Autorização e privacidade

Os endpoints pessoais aceitam apenas sessões `barbeiro`/`admin` com vínculo profissional válido. Não recebem um ID arbitrário de profissional. Na consulta, parâmetros diferentes de data/paginação são rejeitados. Nas ações, o ID identifica o atendimento, mas seu dono e unidade são novamente validados no backend, sob a trava.

Um gestor não usa sua permissão administrativa para agir sobre outro profissional no endpoint pessoal, mesmo que administre a unidade. Cliente e recepção não podem usar esses endpoints. Unidade incompatível, profissional inativo, vínculo ausente ou ambíguo não concedem acesso.

O retorno profissional contém nome/telefone do cliente, serviço/duração, horário, status, unidade e observação do atendimento. Não inclui endereço, e-mail do cliente, preço, credenciais ou autores do histórico interno. Respostas de status retornam somente ID, status e timestamps operacionais. Falhas usam o tratamento de erros existente, sem stack trace para o navegador.

## Status e transições

| Status | Significado | Próximos estados permitidos |
| --- | --- | --- |
| `agendado` | Reserva criada, serviço ainda não iniciado | `confirmado`, `em_atendimento`, `cancelado` |
| `confirmado` | Confirmação da reserva, ainda sem execução | `em_atendimento`, `cancelado` |
| `em_atendimento` | Serviço efetivamente iniciado pelo profissional autorizado | `concluido` |
| `concluido` | Atendimento efetivamente concluído | Nenhum |
| `cancelado` | Reserva cancelada, histórico preservado | Nenhum |

`confirmado` NÃO significa início do serviço. Os quatro estados anteriores foram preservados, e somente `em_atendimento` foi adicionado.

**Iniciar atendimento** exige dono/unidade válidos, estado agendado ou confirmado e horário agendado já alcançado. Não permite outro atendimento em andamento para o mesmo profissional ou cliente. Registra `iniciadoEm` com a hora do servidor e evento no histórico existente.

**Concluir atendimento** exige `em_atendimento`. Registra `concluidoEm`, preserva `iniciadoEm` e acrescenta o evento de status. Conclusão duplicada ou de cancelado é rejeitada. A interface atualiza sua consulta após sucesso, bloqueia ações concorrentes e exibe feedback.

Os campos `iniciadoEm` e `concluidoEm` são opcionais, com default `null`. `createdAt`, `updatedAt` e o histórico existente continuam funcionando. Nenhuma data foi inventada para documentos antigos.

## FONTE DE VERDADE PARA ATENDIMENTO CONCLUÍDO

`Agendamento.status === 'concluido'` representa um atendimento efetivamente concluído. É a fonte de verdade para futuras consultas do Programa de Fidelidade, Dashboard e relatórios. Uma reserva `confirmado`, um horário que já passou ou um registro `cancelado` NÃO representa serviço realizado.

Nas novas operações, `concluidoEm` registra quando ocorreu a conclusão e `iniciadoEm` registra o início. Registros legados concluídos podem não possuir esses timestamps; continuam legíveis, sem migração automática. Uma futura métrica por data de execução deve definir explicitamente como tratar esses legados, sem confundir `dataHora` (horário reservado) com `concluidoEm` (execução concluída).

Esta etapa não implementa fidelidade ou novos relatórios. A criação/remarcação não pode gravar conclusão como atalho: o fluxo operacional deve ser respeitado.

## Compatibilidade com as Etapas 4 e 5

O fluxo Barbearia → Serviço → Profissional → Data → Horário → Confirmação permanece. Expediente, dias abertos, duração completa, timezone/DST, vínculo por unidade, conflito do cliente entre unidades e sobreposição do profissional continuam nas mesmas funções.

`STATUS_ATIVOS` agora inclui `em_atendimento`, mantendo a reserva do intervalo durante a execução. `STATUS_REMARCAVEIS` contém somente `agendado` e `confirmado`. Depois do início, o atendimento não pode ser remarcado nem cancelado pelo fluxo operacional. A regra de antecedência do cliente continua preservada.

A trava global do MongoDB standalone, as reservas por minuto com índice único e as comparações de versão/status foram reutilizadas. A conclusão libera reservas depois de persistir o estado. Escritas de resultado incerto continuam sujeitas à recuperação explícita da Etapa 5, com escritores parados; não foi introduzida expiração automática insegura. O planejador de recuperação reconhece o novo status ativo.

Cancelamentos do cliente aparecem como cancelados na data correspondente. Remarcação modifica o mesmo documento: sai da data/profissional anterior e aparece no destino, com indicação **Remarcado** derivada do histórico existente. Não há segunda agenda nem coleção de histórico.

Documentos sem unidade são aceitos na agenda do profissional correspondente e exibem **Unidade não registrada**. Nenhuma unidade é atribuída automaticamente. A seleção do dia usa o fuso da unidade atual; a exibição preserva o fuso registrado no agendamento, com fallback para a unidade registrada. Se ambos faltarem, a apresentação informa UTC e **fuso não registrado**, conforme a Etapa 5. Vínculos historicamente inconsistentes não são reconstruídos por suposição.

## Endpoints

| Método e rota | Comportamento |
| --- | --- |
| `PUT /api/barbeiros/:id/vinculo-gestor` | Novo. Vincula a própria identidade administrativa a cadastro profissional autorizado. Corpo `{}`. |
| `GET /api/barbeiros` | Retorno da equipe acrescenta `gestor`, `vinculoProprio` e `podeVincularGestor`; mantém filtro por unidades autorizadas. |
| `GET /api/portal/profissional/vinculo` | Novo. Retorna identificação pública do profissional/unidade da sessão. |
| `GET /api/portal/barbeiro?data=AAAA-MM-DD&pagina=1&limite=20` | Evoluído. Agenda pessoal limitada por dia, paginação, próximo e atendimento em andamento. |
| `PATCH /api/portal/barbeiro/agendamentos/:id/status` | Evoluído. Corpo `{ "status": "em_atendimento" }` ou outro destino permitido. Aceita gestor somente com vínculo pessoal válido. |

Erros principais: 400 para entrada/transição inválida; 401 sem sessão; 403 sem papel/vínculo; 404 para atendimento/profissional não autorizado; 409 para concorrência/identidade duplicada; 422 para início antecipado ou cadastro inativo na vinculação.

## Arquivos e componentes

Backend: `models/Agendamento.js`; `services/agendaProfissional.js`, `operacoesAgenda.js`, `disponibilidadeAgenda.js`; `controllers/profissionalPortalController.js`, `vinculoGestorController.js`, `barbeiroController.js`, `portalController.js`; rotas `portalRoutes.js` e `barbeiroRoutes.js`.

Frontend: componente existente `pages/barbeiro-portal/barbeiro-portal.page.*`; equipe `pages/barbeiros/barbeiros.page.*`; `models/agenda-profissional.model.ts`; serviços `portal.service.ts`, `barbeiro.service.ts`, `auth.guard.ts`, `confirmacao.service.ts`; navegação `app.*`. O histórico do cliente reconhece o novo rótulo. O botão de novo agendamento foi retirado da Home da gestão, mantendo a área administrativa de agenda.

## Testes e verificação final

| Verificação | Resultado |
| --- | --- |
| Backend completo, `npm test` | 156 aprovados, nenhum removido |
| Frontend completo, `npm test -- --watch=false` | 72 aprovados, nenhum removido |
| TypeScript aplicação, `npx tsc --noEmit -p tsconfig.app.json` | Aprovado |
| TypeScript testes, `npx tsc --noEmit -p tsconfig.spec.json` | Aprovado |
| Angular, `npm run build` | Aprovado; bundle inicial 570,75 kB, aviso conhecido de limite 500 kB |
| `node scripts/verificar-concorrencia.js` no backend | Aprovado com MongoDB temporário isolado |
| Visual 390px | Validado antes da interrupção: horários, ações, início/conclusão e ausência de rolagem horizontal |
| Visual 768px e 1280px | Validado na retomada: cartões, datas, próximo atendimento, ações e ausência de rolagem horizontal |

Todas as verificações foram executadas em comandos separados. A primeira execução backend dentro do sandbox não conseguiu conectar ao servidor HTTP local (`EACCES`); a mesma suíte passou com permissão de loopback, sem alteração de testes. Não existe script de lint configurado no projeto.

Os testes novos cobrem identidade pessoal, cliente bloqueado, parâmetros arbitrários, gestor sem vínculo, gestor restrito à própria agenda, unidades, profissional alheio, ordenação/paginação, DST, transições, timestamps, duplicidade, reservas e legado. No frontend cobrem consulta, mudança de data, loading, vazio, próximo atendimento, início, conclusão, erro, atualização, confirmação de cancelamento e guard do gestor-profissional.

A integração utiliza um processo `mongod` próprio, porta livre, diretório temporário validado e banco descartável. Não lê `.env` nem utiliza `MONGODB_URI`. Confirma vínculo sem duplicação, catálogo por unidade, agenda real consultada no MongoDB, remarcação, cancelamento, disputa por início e conclusão autorizada. Preserva também os cenários da Etapa 5 de conflito, concorrência, histórico e recuperação.

A verificação visual utilizou o build Angular real com respostas fictícias em servidor de prévia isolado, fora do repositório. Foram conferidos anterior/seguinte/Hoje, vazio, loading, ação pendente, falha de início, falha de conclusão e sucesso. Isso valida apresentação/interação; a persistência foi validada separadamente na integração MongoDB isolada. Nenhum atendimento real foi operado.

## Como executar e testar manualmente

Com as dependências e a configuração local já existentes, execute `npm run dev` dentro de `backend` e, em outro terminal, `npm start` dentro de `frontend`. Não é necessário seed ou migration. Não versione `.env`.

Para testes de escrita, use banco de desenvolvimento isolado. Entre como gestor, abra Equipe/Barbeiros e reutilize o cadastro que representa a própria pessoa. Confirme **Vincular minha identidade**. Verifique o rótulo Gestor e o acesso **Minha Agenda**. Um gestor sem vínculo deve continuar somente com acesso administrativo.

Crie uma reserva de teste pelo fluxo do cliente, escolhendo a unidade e o profissional. Abra Minha Agenda, navegue entre datas e retorne a Hoje. No horário permitido, inicie e conclua o serviço; verifique o histórico do cliente. Tente repetir a conclusão, operar outro profissional, cancelar um atendimento já iniciado ou remarcar um intervalo ocupado: a API deve rejeitar.

Para a integração automática, execute `node scripts/verificar-concorrencia.js` no backend. É necessário `mongod` no PATH ou a variável `MONGOD_BIN` apontando para sua instalação; o runner cria seu próprio ambiente e o remove ao terminar.

## Limitações conhecidas

- Um cadastro profissional pertence a uma unidade; múltiplos vínculos simultâneos por identidade exigem evolução futura. E-mails legados duplicados exigem revisão explícita.
- O vínculo não possui fluxo de desvinculação nesta etapa. Nenhuma identidade real foi provisionada automaticamente.
- A autenticação e seu provisionamento de contas foram mantidos; não se trata de uma migração para um novo sistema de usuários.
- A atualização após ação própria é automática; mudanças realizadas por outra sessão exigem **Atualizar agenda**. Não há WebSocket.
- A trava global prioriza consistência no standalone e pode responder 409 durante outra escrita. Sua recuperação exige o procedimento administrativo documentado na Etapa 5.
- Reservas continuam cobrindo a duração prevista. Um atendimento atrasado não estende automaticamente seu intervalo, mas outro atendimento não pode ser iniciado enquanto o profissional/cliente já estiver em atendimento.
- Endpoints administrativos legados de leitura global e formulários administrativos antigos não foram reescritos nesta etapa. A operação pessoal deve usar Minha Agenda; a revisão global desses módulos permanece pendente. Não se deve interpretar esta entrega como isolamento completo de todos os módulos legados.
- O aviso de bundle permanece. O calendário mensal e as demais funcionalidades da Etapa 7 não foram iniciados.
