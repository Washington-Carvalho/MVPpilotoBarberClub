# Etapa 9 — Dashboard Gerencial essencial

## Diagnóstico e decisão

O HEAD inicial era `4f7ba8e`, com somente a alteração preexistente de analytics em `frontend/angular.json`. Não havia arquivos não rastreados. Foram analisados os guias das Etapas 6–8, models, autenticação, autorização por unidade, dashboard e navegação Angular.

A página existente `/dashboard` carregava listas completas de agendamentos, clientes, serviços e profissionais, calculando indicadores no navegador. O faturamento usava o preço atual do serviço, inadequado para uma métrica histórica. Não existia API específica de indicadores nem biblioteca de gráficos. A página foi evoluída no mesmo local, mantendo o padrão visual e as outras telas administrativas. O faturamento foi retirado deste dashboard, pois não faz parte desta etapa.

Baseline confirmado antes das alterações: 213 testes backend, 121 frontend, TypeScript aplicação/testes e build aprovados. O aviso de bundle acima de 500 kB já existia. Nenhuma dependência foi adicionada.

## Arquitetura e endpoint

`DashboardPage` → `DashboardService` Angular → `GET /api/dashboard` → autenticação e papel admin → `consultarDashboard` → agregações MongoDB. Não são retornadas listas de atendimentos nem dados pessoais de clientes. A rota é somente GET; consultar não cria, altera ou reconcilia documentos.

Parâmetros permitidos:

- `unidade=todas` (padrão) ou ObjectId de uma unidade administrada.
- `periodo=hoje|7dias|30dias|mes` (padrão `mes`).
- A API também aceita `periodo=personalizado&inicio=AAAA-MM-DD&fim=AAAA-MM-DD`, até 92 dias inclusivos. A interface desta etapa oferece somente os quatro atalhos solicitados.

Períodos desconhecidos, datas impossíveis/invertidas, intervalos maiores que 92 dias, parâmetros extras e identificadores inválidos retornam 400. Unidade alheia retorna 404. Sem sessão retorna 401; cliente, barbeiro e recepção retornam 403. Gestor sem unidade recebe resposta vazia com zeros. Até 100 unidades por gestor; acima disso retorna 422 explicitamente, sem consolidado truncado.

A resposta contém unidades autorizadas (ID/nome), intervalos civis e UTC por unidade, data da consulta, total e contagem por status, clientes distintos, assinaturas atuais, resgates e série diária preenchida com zeros.

## Indicadores e referências temporais

| Indicador | Fonte e regra |
| --- | --- |
| Total e distribuição | `Agendamento.dataHora` dentro do intervalo; estados reais agendado, confirmado, em_atendimento, concluido e cancelado. Cada documento entra uma vez. |
| Concluídos por dia | Status atual `concluido`, agrupado pela **data agendada**, não por `concluidoEm`. A soma corresponde ao card de concluídos. |
| Clientes atendidos | IDs distintos de cliente entre os agendamentos concluídos do período; deduplicados também entre unidades. Cancelados não contam. |
| Assinaturas ativas agora | Contrato com status `ativa` e ao menos um período aplicado contendo o instante atual (`inicio <= agora < fim`). Expiradas e suspensas não contam. |
| Assinaturas pendentes agora | Contratos atualmente `pendente`, independentemente da data de criação e do filtro de período. |
| Recompensas resgatadas | Quantidade de movimentos `tipo=resgate`, pela data efetiva `MovimentoFidelidade.data`. Créditos, ajustes e recompensas apenas disponíveis não contam. |

`confirmado` continua significando confirmação da reserva, separado de `em_atendimento`. Remarcações alteram o mesmo documento: conta-se sua data atual, sem somar eventos do histórico. Resgates são documentos efetivos protegidos pela referência única da Etapa 7; repetir a operação não cria outra recompensa resgatada.

As assinaturas são uma situação **atual**, explicitamente rotulada, e não uma fotografia histórica do intervalo selecionado. Um pagamento isolado não equivale a uma assinatura ativa; o contrato também precisa estar ativo. O lookup retorna no máximo um período para não multiplicar contratos.

## Datas, fusos e consolidado

Hoje é o dia civil da unidade no instante único capturado no começo da consulta. Últimos 7/30 dias incluem hoje e os 6/29 dias anteriores. Mês atual começa no dia 1 e termina hoje. O filtro inclui o dia final inteiro, usando UTC `[início do primeiro dia, início do dia seguinte ao final)`.

Reutilizam-se `partesLocais`, `validarData` e `intervaloDia`, com tratamento de DST e dias de 23/25 horas. Não são somadas 24 horas para obter o próximo dia civil. Unidade antiga sem timezone usa o default existente `America/Sao_Paulo`; timezone inválido é recusado.

No consolidado, cada unidade aplica o filtro em **seu próprio timezone**. Perto da meia-noite, Hoje pode representar datas civis diferentes entre unidades. O gráfico soma rótulos civis iguais e inclui a união das datas consultadas. Os intervalos e fusos podem ser vistos em “Como interpretar datas e unidades”. Essa consolidação não representa um único intervalo UTC comum.

Unidades inativas administradas continuam disponíveis para consultar seu histórico. Não se usa o vínculo atual do barbeiro para inventar uma unidade histórica. Agendamentos sem unidade ficam fora deste dashboard e permanecem intactos nas agendas/históricos legados. Concluídos com unidade, mas sem timestamp de conclusão, contam pela data agendada conforme a mesma regra dos demais.

## Agregações, índices e limites

O backend resolve primeiro as unidades pelo `filtroUnidades` existente (`adminEmail` da identidade autenticada). As três consultas de agregação são executadas em paralelo:

1. Agendamentos: `$match` por unidade/intervalo/status, seguido de `$facet` com contagem por status, agrupamento por cliente e série diária. `$dateToString` recebe o timezone da unidade via `$switch`.
2. Assinaturas: filtro por unidades/status, `$lookup` limitado a um período vigente aplicado, filtro de atividade e `$group` por status.
3. Fidelidade: filtro por unidade/intervalo/tipo resgate e `$count`.

Cada agregação possui `maxTimeMS: 5000`. O navegador não calcula indicadores a partir de registros individuais; apenas dimensiona visualmente as barras a partir das contagens recebidas.

Índices novos: `Agendamento {barbearia:1,dataHora:1}` e `MovimentoFidelidade {barbearia:1,tipo:1,data:1}`. Os índices anteriores começam por cliente/profissional ou colocam outros campos antes da data, portanto não cobriam diretamente estes filtros. Assinaturas reutilizam índice iniciado por barbearia; lookup de períodos reutiliza assinatura/início e assinatura/fim. Nenhum índice foi removido e nenhum schema de documento precisou de novos campos. A inicialização normal do projeto poderá criar os índices declarados; não foi executada contra o banco real nesta etapa.

## Interface, acesso e responsividade

A página mantém rota e estilo visual existentes. Exibe dez cards, seletor de unidade/consolidado, quatro períodos rápidos, Atualizar indicadores e exatamente dois gráficos de barras em HTML/CSS: concluídos por dia e distribuição por status. Não foi adicionada biblioteca. Rótulos, datas e números permanecem legíveis sem depender das cores; elementos decorativos são ocultados dos leitores de tela.

Nova consulta cancela a anterior. Durante loading e erro, os indicadores antigos ficam ocultos para não serem confundidos com o novo filtro. Atualizar é desabilitado durante carregamento. Zero é um resultado válido, com mensagem de ausência de dados. Erro não exibe stack trace nem é apresentado como estado vazio.

Dashboard e link Visão geral são exclusivos de admin. Recepção continua com acesso às telas operacionais e passa a entrar em `/agendamentos`, evitando redirecionamento circular ao dashboard agora restrito. Cliente e barbeiro mantêm seus destinos anteriores. Minha Agenda do gestor-profissional não foi alterada. As demais páginas administrativas permanecem disponíveis conforme suas permissões existentes.

Visual validado em **390, 768 e 1280 px**, com build Angular e API reais em preview de loopback ligado a MongoDB descartável. Cards, filtros, troca Hoje/7 dias, gráficos, legendas, unidade vazia, loading e falha controlada foram inspecionados. Sem rolagem horizontal indevida. Capturas `etapa9-390.png`, `etapa9-768.png` e `etapa9-1280.png` ficam na pasta de visualizações da sessão, fora do Git. O preview, as credenciais fictícias e os dados temporários não integram a aplicação.

## Testes e regressão

Verificações finais executadas separadamente:

- Backend: **242 testes aprovados** (213 anteriores + 29 desta etapa), nenhum ignorado ou removido.
- Frontend: **137 testes aprovados**, em 12 arquivos (121 anteriores + 16 novos).
- TypeScript aplicação: aprovado.
- TypeScript testes: aprovado.
- Build Angular: aprovado; bundle inicial 584,47 kB, aviso de orçamento acima de 500 kB preservado.
- `git diff --check`: sem erros. Não existe script de lint configurado.

`dashboard.test.js` usa MongoDB temporário isolado: todos os status, clientes distintos, remarcação, cancelado, legado sem unidade, limites inclusivo/exclusivo, fusos diferentes, mudança de mês, DST, filtros rápidos, unidades vazias, contratos vigentes/expirados/suspensos/pendentes, referência de resgate duplicada e ausência de escrita durante consulta. Exercita HTTP autenticado e autorização (401/403), unidade própria/alheia/consolidado, IDs e períodos inválidos/excessivos e tentativa de query arbitrária. O retorno é verificado para não conter ID de cliente.

`dashboard.page.spec.ts` cobre cards/gráficos, filtros, atualização, cancelamento de consulta anterior, loading, erro sem stack, zeros, unidade ausente, legendas, guard por perfil, destino da recepção e contrato HTTP somente com filtros. A geometria responsiva foi validada no navegador, não inferida do jsdom.

As suítes completas preservam regressões das Etapas 4–8: multiunidade, disponibilidade, timezone, conflitos e concorrência, histórico, portal profissional, transições, fidelidade, contratos, períodos, pagamentos e recuperação. Nenhum teste de escrita, seed ou migration utilizou MongoDB real.

## Arquivos principais e explicação didática

Backend: `services/dashboard.js` reúne período, escopo autorizado e agregações; `routes/dashboardRoutes.js` é o adaptador HTTP pequeno, sem controller duplicado; `app.js` monta a rota; models de Agendamento/MovimentoFidelidade recebem índices. Frontend: `dashboard.page.ts/html/scss` foi evoluído, `dashboard.service.ts` define a resposta tipada e a chamada; `app.routes.ts`, `app.html` e `auth.service.ts` ajustam navegação. Testes ficam junto aos serviços/componentes. Este guia está em `docs/etapa-9.md`.

Ao selecionar um período, Angular envia apenas filtros. Express determina quais unidades pertencem ao gestor, converte datas civis para UTC e pede ao MongoDB contagens agregadas. Angular recebe números e os desenha. Isso evita trafegar dados pessoais, duplicar regras de negócio no navegador e contar duas vezes o mesmo cliente.

## Execução e teste manual

Execute `npm run dev` em backend e `npm start` em frontend, usando a configuração local existente. Entre como gestor e abra Visão geral. Alterne os quatro períodos, uma unidade específica e o consolidado; compare os números com agendamentos de um banco de desenvolvimento isolado. Confirme que um cliente com duas conclusões aparece uma vez, cancelamento não é conclusão, e assinatura expirada não é ativa. Atualize após mudanças na operação. Nunca produza dados de teste no banco real.

## Limitações conhecidas

Não há receita/faturamento, metas, exportação, relatórios financeiros avançados, cache ou atualização automática. O gráfico de concluídos representa o estado atual dos agendamentos pela data reservada, não produtividade por instante efetivo de execução. Indicadores podem mudar após remarcação/status.

MongoDB standalone não fornece aqui um snapshot transacional entre as três agregações: uma escrita concorrente pode produzir pequena diferença temporal entre grupos, resolvida ao atualizar. Dentro do grupo de agendamentos, cards/clientes/série vêm do mesmo facet. Resultados não são armazenados nem anunciados como fotografia histórica auditável.

Intervalos têm até 92 dias e gestores até 100 unidades; grandes volumes podem atingir o limite de cinco segundos e exigir otimização futura. Unidades sem vínculo e registros sem unidade não são estimados. Endpoints legados fora deste módulo não passaram por reescrita global de autorização. O aviso de bundle continua. A Etapa 10 não foi iniciada.
