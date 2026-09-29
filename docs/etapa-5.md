# Etapa 5 — Consolidação da agenda e histórico do cliente

## Escopo e retomada

Evolução do projeto existente, sem reescrita, dependências novas, migração ou seed no banco real. A Etapa 6 não foi iniciada.

Na auditoria da retomada, `main` estava dois commits à frente de `origin/main`: `abd9b59` (expediente/timezone) e `418c0fd` (operações compartilhadas, conflitos e remarcação). O working tree já continha o controller e testes do histórico, paginação da Agenda, rota de detalhe, componente Angular do histórico, pipe de data e parte da integração da remarcação. Não havia `docs/etapa-5.md`. A auditoria confirmou 119 testes backend e 40 frontend aprovados; as alterações foram continuadas, sem reversão/reimplementação. A preferência anterior de analytics em `frontend/angular.json` foi preservada e excluída dos commits.

Após a retomada foram concluídos: recuperação explícita da trava, fortalecimento de falhas com resultado desconhecido, histórico paginado, modo Remarcar/Cancelar remarcação, cancelamento de consultas obsoletas, tratamento visual dos legados, testes de autorização/recuperação/frontend e verificação responsiva.

## Arquitetura e comunicação entre camadas

Angular reutiliza `ClientePortalPage`, formulários reativos, roteamento por query parameters e `PortalService`. O formulário envia IDs, instante ISO com offset e observações à API autenticada. O cliente é obtido pelo e-mail da sessão; não é escolhido pelo corpo da requisição. Express encaminha criação/remarcação para `operacoesAgenda`, que autoriza, valida a unidade e o expediente, verifica conflitos, reserva os minutos e persiste no MongoDB. O frontend somente confirma sucesso após a resposta da API.

O histórico é consultado diretamente na coleção de Agendamentos. O novo `HistoricoClienteComponent` apresenta uma página por vez. Não existe coleção de histórico duplicada; o array de auditoria já existente em cada agendamento recebe eventos de criação/remarcação/status.

Foram reaproveitados catálogo de unidades ativas, filtro de profissionais por unidade, serviços globais, autenticação/roles, autorização de unidades, model de agendamento, status, cancelamento e índice único de reservas por profissional/minuto. A correção da área clicável dos horários feita na Etapa 4 foi mantida.

## Expediente e dias de funcionamento

`Barbearia.horarioAbertura`, `horarioFechamento`, `diasFuncionamento` e `timezone` são os campos existentes. O expediente é o mesmo em todos os dias abertos; não foram criados campos concorrentes nem horários individuais por dia. Dias seguem 0=domingo até 6=sábado.

`tempoAgenda.js` exige início maior ou igual à abertura e fim menor ou igual ao fechamento, considerando toda a duração. Um serviço de 60 minutos não começa às 17:30 em unidade que fecha às 18:00. Dias fechados retornam 422 com “Esta unidade não funciona nesta data.”. A mesma validação é usada para criar e remarcar. As sugestões avançam de 30 em 30 minutos a partir da abertura, preservando a cadência existente; a API valida qualquer minuto integral dentro do expediente, mesmo que não seja uma das sugestões.

Mantida antecedência mínima de uma hora para o novo horário. Clientes podem remarcar ou cancelar somente até duas horas antes do atendimento original ativo. O frontend exibe as regras e as mensagens do backend.

## Datas, timezone e DST

MongoDB continua armazenando `dataHora` como Date (instante UTC). Novas requisições de data/hora precisam de `Z` ou offset explícito; nenhuma migração de datas foi executada. A data escolhida no calendário é uma data civil da unidade, não do navegador nem do servidor.

`Intl.DateTimeFormat` converte entre instante e data/hora no fuso IANA da unidade. A geração encontra os offsets próximos à data e verifica a conversão de volta: horas inexistentes na mudança para horário de verão são descartadas, enquanto horas repetidas correspondem a dois instantes UTC diferentes. O frontend mostra hora e deslocamento (`GMT-3`, por exemplo) para distingui-los. Abertura ambígua usa o primeiro instante e fechamento ambíguo usa o último; limites inexistentes são recusados e pedem revisão do expediente. Duração significa minutos efetivamente decorridos, inclusive durante transições de DST.

Novos agendamentos registram o timezone utilizado, fim, duração e preço. A exibição usa o timezone registrado; na ausência dele, utiliza o da unidade vinculada. Se ambos faltarem, mostra UTC e a indicação “fuso não registrado”, sem presumir uma unidade histórica. A ausência de configuração em unidades antigas usa os defaults do schema (09:00–18:00, segunda a sábado, America/Sao_Paulo), apenas em leitura.

## Conflitos por intervalo

Um intervalo ocupa `[início, fim)`: há conflito quando `inícioA < fimB` e `fimA > inícioB`. Horários adjacentes são permitidos. `agendado` e `confirmado` bloqueiam disponibilidade; `cancelado` e `concluido` não bloqueiam. Não foram inventados status adicionais.

As consultas consideram o profissional **ou o cliente** e não se restringem à unidade. Assim, o mesmo cliente não agenda simultaneamente com profissionais de unidades diferentes. Na remarcação, o próprio `_id` é excluído. A duração registrada prevalece sobre a duração atual do serviço; legados usam a duração disponível no serviço. Um legado ativo sem duração recuperável é tratado conservadoramente como indisponibilidade e exige revisão, em vez de duração zero.

Consultas de disponibilidade trazem somente candidatos relevantes por pessoa/intervalo, com fallback para ativos antigos sem `fimHora`. Os índices declarados no Agendamento são `{cliente, status, dataHora}` e `{barbeiro, status, dataHora}`. O índice único de ReservaAgenda `{barbeiro, minuto}` foi preservado. Não houve criação manual de índices no banco real durante os testes; a inicialização normal do projeto conserva o comportamento do Mongoose para índices declarados.

## Concorrência e limites do MongoDB standalone

O ambiente é standalone e não oferece transações multidocumento. `TravaAgenda` usa um documento com `_id: agenda`, token de operação e data de aquisição. A unicidade do `_id` permite somente um escritor de agenda por vez, inclusive entre processos da API. Nova tentativa concorrente recebe 409 e deve tentar novamente. A proteção por minuto continua sendo uma segunda barreira para o profissional.

A trava global abrange criação, remarcação, mudança de status, cancelamento e exclusão administrativa. Isso também serializa a checagem do cliente em unidades diferentes. Não há Redis, fila, espera ilimitada ou TTL. Expiração por tempo seria insegura se um escritor apenas estivesse lento. Cada operação libera somente a trava cujo token possui.

Erros de validação conhecidos liberam a trava depois da compensação. Erro de gravação com resposta perdida é verificado pelo marcador privado `operacaoAgenda`: se a gravação já contém o marcador, a operação pode terminar a limpeza. Se o resultado continuar desconhecido, **a trava permanece**, mesmo quando a leitura ainda mostra o registro anterior: essa leitura não prova que uma escrita atrasada nunca será efetivada. Falhas de processo ou de limpeza também mantêm o bloqueio até recuperação explícita. Leituras continuam disponíveis.

Essa solução favorece consistência e simplicidade no TCC, com menor disponibilidade em falhas raras e serialização entre unidades. Não promete atomicidade de múltiplos documentos nem protege contra scripts externos que gravem diretamente sem respeitar a trava. Todos os escritores da API precisam executar esta versão; não operar simultaneamente com versões antigas.

## Recuperação explícita da trava

`backend/scripts/recuperar-agenda.js` é uma ferramenta de manutenção, não um endpoint público. Sem parâmetros de execução, apenas lê a trava, com autoIndex/autoCreate desativados. Usa a configuração de conexão existente sem imprimir URI ou credenciais.

Procedimento, dentro de `backend`:

1. Pare **todas** as instâncias da API, jobs, scripts de escrita e qualquer recuperador anterior. Confirme também que não restam escritas pendentes no banco. O comando não consegue comprovar sozinho que processos em outras máquinas foram encerrados; essa é uma pré-condição operacional obrigatória.
2. Inspecione: `node scripts/recuperar-agenda.js`.
3. Se existir trava, copie somente o token `operacao` retornado e execute: `node scripts/recuperar-agenda.js --executar --confirmar-escritores-parados --operacao TOKEN_INSPECIONADO`.
4. O comando troca o token com comparação atômica. Outro recuperador com o token antigo é recusado. Consulta os agendamentos ativos, valida duração e conflitos de cliente/profissional, reconstrói as reservas por minuto a partir dos documentos efetivamente persistidos e só depois libera a trava com seu novo token. Não altera agendamentos, unidade, datas, preços ou status.
5. Se detectar dados incompletos/conflitantes, recusa antes de apagar reservas. Corrija o problema em manutenção, com decisão explícita do responsável. Se falhar durante a reconstrução, a trava continua bloqueando escritores; mantenha todos parados, inspecione o novo token e repita a recuperação. A reconstrução é retomável. Não apague a trava manualmente como atalho.
6. Confirme a inspeção sem trava e reinicie a API. Se não houver trava, não há recuperação a executar; a ferramenta não cria um bloqueio artificial nem executa manutenção automática.

A reconstrução substitui apenas documentos derivados de ReservaAgenda sob manutenção exclusiva. Se a queda ocorreu antes de alterar o agendamento, restaura sua reserva original. Se ocorreu depois de persistir a remarcação, reconstrói o novo intervalo e remove a reserva antiga/órfã. Não há deadlock sem saída: existe procedimento explícito, mas não há desbloqueio automático arriscado. A ferramenta foi executada somente no MongoDB temporário isolado nesta etapa.

## Remarcação

O botão **Remarcar** entra no formulário existente e mantém o ID do atendimento, serviço disponível, unidade existente e observações. Profissional, data e horário são escolhidos novamente, pois precisam de disponibilidade atual. Legado sem unidade exige seleção explícita.

O modo tem identificação do atendimento original, “Confirmar remarcação” e “Cancelar remarcação”. Cancelar o modo apenas limpa o formulário e volta à Agenda. O parâmetro `remarcar` permite recarregar a página e buscar o atendimento autorizado. Consultas obsoletas são canceladas; confirmação fica bloqueada durante carregamento ou erro.

A confirmação usa PUT no mesmo ID, com `versao` igual ao `updatedAt` consultado. Versão antiga retorna 409. O backend reaplica autorização e todas as regras de uma nova reserva, sob a trava. A ordem é:

1. Reservar os novos minutos que ainda não pertencem ao atendimento.
2. Atualizar o documento com comparação de versão e registrar evento com data/unidade/profissional/serviço anteriores.
3. Remover apenas as reservas que ficaram fora do novo intervalo.

Se a nova seleção for inválida, o documento e a reserva anteriores permanecem. Se houver rejeição de escrita, desfaz apenas os novos minutos. Resultado incerto não é anunciado como sucesso nem como preservação garantida: a UI orienta a recarregar a Agenda e a trava exige inspeção quando necessário. “Agendar novamente” no Histórico continua criando uma nova reserva, com significado distinto de Remarcar.

## Histórico paginado e legados

`GET /api/portal/cliente/historico` identifica o cliente ativo pela sessão. IDs de cliente enviados arbitrariamente não alteram esse escopo. Usa os próprios agendamentos concluídos/cancelados ou cuja data já passou; um agendado passado aparece com seu status real, não como concluído.

Ordena por `dataHora` decrescente e `_id` decrescente. Parâmetros `pagina` (a partir de 1) e `limite` (padrão 20, máximo 50); números inválidos retornam 400. Consulta `limite+1` para informar `temProxima`, sem carregar todo o histórico nem contar toda a coleção. Resposta: `{itens, pagina, limite, temProxima}`. O frontend usa Anterior/Próxima, desabilita controles durante carga e no fim, oferece repetição após erro e apresenta estado vazio. A Agenda futura também foi paginada; a Home mantém somente o próximo atendimento.

Cada card mostra data/hora, unidade, serviço, profissional, duração, preço e status quando disponíveis. Legados sem unidade exibem **“Unidade não registrada”**. Serviço/profissional removidos têm texto de fallback. Não há backfill ou inferência de unidade pelo profissional atual. Duração/preço antigos dependem do cadastro atual quando o registro não contém snapshot; não são valores históricos reconstruídos.

## Endpoints novos ou alterados

| Endpoint | Regra/alteração |
| --- | --- |
| GET `/api/portal/cliente/historico` | Novo: histórico próprio paginado e projeção limitada. |
| GET `/api/portal/cliente/agendamentos/:id` | Novo: detalhe próprio para retomar remarcação; ID alheio recebe 404. |
| PUT `/api/portal/cliente/agendamentos/:id/remarcar` | Novo: altera o mesmo atendimento, exige versão e valida disponibilidade. |
| GET `/api/portal/cliente/horarios` | Expediente/dias/timezone e conflitos de cliente/profissional; `agendamento` opcional exclui somente atendimento próprio remarcável. |
| POST `/api/portal/cliente/agendamentos` | Regras centralizadas, snapshots e gravação protegida. |
| GET `/api/portal/cliente?visao=agenda` | Somente futuros ativos, paginados; `visao=historico` não carrega lista ilimitada. |
| PATCH `/api/portal/cliente/agendamentos/:id/cancelar` | Autorização própria, regra de antecedência e trava compartilhada. |
| PATCH `/api/portal/barbeiro/agendamentos/:id/status` | Vínculo do profissional autenticado, transições e trava. |
| POST/PUT/DELETE `/api/agendamentos[/:id]` | Escritas compartilham validação/trava e autorização de unidade; atualização de agenda verifica versão. |

401 sem autenticação; 403 para perfil sem acesso; 404 para recurso inexistente/não autorizado; 400 para entrada inválida; 409 para conflito/concorrência/versão; 422 para expediente/dia/antecedência. Erros internos passam pelo middleware e não expõem stack ou mensagem bruta do MongoDB.

Não foi feita reescrita dos endpoints administrativos de **leitura** legados (`listar`/`buscarPorId`) ou dashboards. Seu escopo global precisa de revisão em etapa futura, conforme limite solicitado. O isolamento desta etapa não deve ser apresentado como auditoria completa da aplicação.

## Arquivos principais e schemas

Novos no backend: `services/tempoAgenda.js`, `services/travaAgenda.js`, `services/operacoesAgenda.js`, `services/recuperarAgenda.js`, `services/paginacao.js`, `models/TravaAgenda.js`, `controllers/historicoClienteController.js`, respectivos testes, `support/agendaMemoria.js`, `scripts/verificar-concorrencia.js` e `scripts/recuperar-agenda.js`.

Alterados no backend: `models/Agendamento.js`, `services/disponibilidadeAgenda.js`, `services/contextoAgendamento.js`, controllers de agendamento/portal/cliente, rotas do portal, middleware de erros e testes existentes para conservar seus cenários. `Agendamento` recebeu campos opcionais/default null para `fimHora`, `duracaoMinutos`, `precoRegistrado`, `timezone`, marcador privado `operacaoAgenda`, detalhes de auditoria e índices. A nova coleção de trava guarda somente exclusão de escritores; não é histórico duplicado. Barbearia/Cliente/Barbeiro/Servico não ganharam campos duplicados nesta etapa.

Novos no frontend: `pages/cliente-portal/historico-cliente.component.ts` e testes; `pipes/data-unidade.pipe.ts` e testes. Alterados: `cliente-portal.page.ts/html/scss`, `cliente-portal.booking.spec.ts`, `services/portal.service.ts`, `models/agendamento.model.ts`. Documentação: este guia e link no README. Nenhuma dependência adicionada.

## Testes e verificação

- Backend: **131 testes aprovados**, incluindo todos os cenários anteriores, abertura/fechamento/duração, dias fechados, timezone/DST, conflitos de ambas as pessoas, cancelado não bloqueante, concorrência, mesma reserva, falhas/resposta perdida, aquisição/liberação/recuperação de trava, permissões, legado e paginação.
- Frontend: **56 testes aprovados**, preservando os 40 anteriores; histórico/vazio/erro/paginação/loading sem duplicação, legado sem unidade, timezone/DST, modo Remarcar, cancelamento sem escrita, atualização do mesmo ID, erro de conflito, mensagem de unidade fechada e fluxo normal.
- TypeScript: `tsconfig.app.json` e `tsconfig.spec.json` aprovados com `--noEmit`.
- Build Angular aprovado. Aviso conhecido de pacote inicial acima do orçamento de 500 kB; orçamento e lint não foram desativados. Não há script de lint configurado nos package.json.
- Integração `node scripts/verificar-concorrencia.js`: mongod standalone **local, temporário e isolado**, porta/diretório/banco próprios, sem ler `.env` nem usar a URI do projeto. Confirmou concorrência de profissional/cliente, remarcação, falha preservando original, cancelamento liberando, recuperação e histórico real paginado. Encerra o processo e remove somente seu diretório validado.
- Verificação visual com build real em **390, 768 e 1280 px**: Agenda, Histórico e remarcação utilizáveis, sem rolagem horizontal. Conferidos loading, vazio, erro, paginação, unidade ausente, cancelamento do modo, confirmação e fluxo normal pelo card da Home. Radios adjacentes e seta do teclado selecionaram o horário correto. A prévia visual utilizou respostas isoladas de teste em memória; persistência e autorização foram validadas nos testes backend/HTTP e MongoDB temporário, sem reserva de teste no banco real.

## Como executar e testar manualmente

Com as dependências existentes instaladas e a configuração local de ambiente preservada:

```powershell
cd backend
npm run dev
```

Em outro terminal:

```powershell
cd frontend
npm start
```

Abra `http://localhost:4200` e entre com a conta cliente já configurada. Em Agenda, use Ver histórico e navegue pelas páginas; confira legados sem unidade. Use Remarcar e confirme que o título/ID são do atendimento original. Cancelar remarcação deve voltar sem alteração. Para gravações manuais de teste, configure antes um banco de desenvolvimento isolado; não faça reservas fictícias no banco compartilhado.

No ambiente isolado, escolha unidade → serviço → profissional → data → horário. Tente data fechada, serviço ultrapassando fechamento, sobreposição do mesmo cliente entre unidades e remarcação para horário ocupado. O backend deve recusar, e uma remarcação inválida deve deixar o atendimento original intacto. Confira que “Agendar nesta unidade” pré-seleciona a unidade e só traz seus profissionais.

Para reproduzir verificações:

```powershell
cd backend
npm test
node scripts/verificar-concorrencia.js # requer mongod no PATH ou MONGOD_BIN
```

```powershell
cd frontend
$env:NG_CLI_ANALYTICS='false'
npm test -- --watch=false
npx tsc --noEmit -p tsconfig.app.json
npx tsc --noEmit -p tsconfig.spec.json
npm run build
```

## Limitações e evolução futura

- Expediente único por dia aberto; não há turnos noturnos, pausas ou agenda individual de folgas modelados atualmente.
- Trava global reduz paralelismo. Quedas exigem manutenção explícita; recuperação depende de escritores realmente parados e de dados ativos consistentes.
- Paginação por offset pode repetir/deslocar itens entre páginas se o histórico mudar simultaneamente; ordenação com desempate por ID é determinística. Cursor é evolução possível para grande volume.
- Legados sem duração recuperável exigem revisão; sem timezone registrado usam fallback explicitado. Nomes/endereço continuam referências atuais, não snapshots históricos.
- Revisão global dos endpoints administrativos de leitura e melhoria do pacote Angular ficam documentadas para trabalho futuro.
- Nenhuma migração, exclusão de agendamentos antigos ou escrita de teste no MongoDB real foi executada. Nenhuma dependência ou infraestrutura externa adicionada.

## Explicação didática da etapa

O que mudou: a agenda agora aplica o expediente real, protege também o cliente, remarca o próprio atendimento com compensação segura e consulta histórico limitado por página. Por quê: impedir choques de horários e perdas de reserva, manter os dados antigos legíveis e evitar carregar todo o banco no navegador. Os arquivos de regras ficam em services do backend; controllers ligam HTTP à regra; models definem persistência; Angular solicita e apresenta os resultados. Para demonstrar no TCC, acompanhe uma requisição do PortalService até `salvarAgendamento`, depois mostre a comparação de intervalos, a reserva por minuto e a consulta paginada do histórico.
