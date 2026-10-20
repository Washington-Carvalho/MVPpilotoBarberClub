# Etapa 7 — Programa de Fidelidade

## Estado encontrado e escopo

A etapa foi continuada sem recriar a agenda, autenticação ou disponibilidade. Os cinco arquivos da implementação parcial eram `backend/src/models/Agendamento.js`, `backend/src/models/ProgramaFidelidade.js`, `backend/src/models/MovimentoFidelidade.js`, `backend/src/services/operacoesAgenda.js` e `backend/src/services/fidelidade.js`. Os dois novos models e o serviço ainda não estavam rastreados. O baseline preservado foi de 156 testes backend e 72 frontend.

Na retomada final já existiam os commits `ca79be7` (persistência) e `4466412` (API, índices e testes isolados). As telas e seus testes estavam no working tree. A preferência preexistente de analytics em `frontend/angular.json` permanece fora dos commits. Nenhuma escrita de teste, seed ou migração foi executada no banco real. A Etapa 8 não foi iniciada.

## Arquitetura e comunicação

Angular usa `FidelidadeService` para chamar `/api/fidelidade` com a sessão existente. Express aplica autenticação, papel e vínculo com a unidade. Os serviços consultam o MongoDB e retornam somente os dados necessários. Cliente, profissional e gestor continuam associados pelo e-mail da sessão; não há contas novas ou duplicadas.

- `ProgramaFidelidade`: configurações por unidade, guardadas como versões sucessivas.
- `MovimentoFidelidade`: extrato de créditos, resgates e ajustes. É a fonte de verdade do saldo.
- `Agendamento.fidelidade`: pequena pendência durável, gravada no mesmo documento da conclusão.
- `TravaAgenda`: exclusão de escritores já existente, reutilizada para regras, resgates e ajustes.

Não há coleção duplicando o histórico de agendamentos, contador manual de pontos, gateway, Redis ou transações multidocumento. Nenhuma dependência npm foi adicionada.

## Configuração por unidade e versões

O gestor configura nome, ativo/inativo, pontos por atendimento, meta de recompensa e descrição do benefício. Sem configuração, o programa fica inativo, com valores sugeridos de 1 ponto por atendimento e meta de 10. Nenhuma unidade é ativada automaticamente.

Cada edição insere uma versão, com `vigenteDesde` e responsável. A API exige a versão consultada para evitar sobrescrever uma alteração concorrente. As versões anteriores não são editadas pela API.

A vigência nova é posterior à configuração anterior e à última conclusão registrada na unidade, inclusive quando os eventos ocorrem no mesmo milissegundo. A edição e a conclusão compartilham a trava. Assim, uma pendência processada depois de uma alteração continua usando a regra vigente em `concluidoEm`.

Créditos já registrados conservam pontos, data, versão e descrição. Os próximos resgates usam a meta e o benefício atuais. Recompensas são disponibilidade derivada do saldo, não cupons emitidos com direito adquirido a uma regra antiga. Essa consequência da edição é informada no formulário.

## Crédito e fonte de verdade

Somente a transição válida para `concluido` gera elegibilidade. `confirmado` continua significando confirmação da reserva; não significa serviço executado. `agendado`, `confirmado`, `em_atendimento` e `cancelado` não geram pontos.

Na conclusão, `operacoesAgenda.mudarStatus` grava atomicamente no Agendamento:

1. `status: concluido`;
2. `concluidoEm`;
3. `fidelidade.estado: pendente`, quando há unidade, ou `ignorado`, quando não há.

Depois da gravação e liberação da trava, tenta processar o crédito. Uma falha nessa tentativa não desfaz o atendimento. O processador lê a pendência persistida e a configuração na data da conclusão; quando ativa, insere o movimento com `$setOnInsert` e referência `atendimento:<id>`.

O índice único da referência e o índice único parcial do agendamento de origem impedem duplicação, inclusive entre processos. Uma colisão inesperada não é tratada como sucesso sem conferir o movimento correspondente. Somente após a escrita o estado passa a `processado`. Programa inativo na conclusão gera `ignorado`.

O saldo é `sum(pontos)` para o par cliente/unidade. A versão do saldo é a quantidade de movimentos, calculada na mesma agregação. Não depende da ordenação de ObjectIds gerados por processos diferentes. O extrato não possui endpoints de edição ou exclusão; correções são novos ajustes auditados.

## Resgates, ajustes e concorrência

Somente gestor da unidade ou profissional com vínculo ativo podem confirmar uso de benefício. O cliente não pode confirmar resgates nem enviar créditos.

Sob a trava global, o backend revalida unidade, identidade, cliente ativo, programa, versão do saldo, versão da regra e saldo suficiente. O desconto vem da configuração, não de um número enviado pelo frontend. O movimento registra pontos negativos, benefício, data, unidade e responsável.

A referência do resgate contém unidade, cliente e versão do saldo. Repetir a mesma operação retorna o movimento existente; não desconta novamente. Operações concorrentes disputam a trava; o concorrente recebe 409. Uma nova tentativa com versão obsoleta também é rejeitada. Créditos podem ser processados paralelamente porque são exclusivamente positivos; todas as operações capazes de diminuir o saldo compartilham a trava.

Ajustes são exclusivos do gestor, exigem inteiro não nulo, justificativa e referência da operação. Ajustes negativos não podem deixar saldo negativo. A interface conserva a referência ao repetir os mesmos dados após uma falha. O ajuste é registrado no extrato e não altera movimentos antigos.

## Recuperação e limites do standalone

### Créditos pendentes

O gestor vê a quantidade pendente e pode reprocessar até 50 por chamada. A operação informa processados, falhas e restantes. Falhas conservam a pendência para nova tentativa. A recuperação lê o MongoDB; funciona após reiniciar a API e não depende de uma fila em memória.

Se o processo cair antes da inserção do crédito, a pendência continua. Se cair após a inserção, antes da confirmação da pendência, o reprocessamento encontra a mesma referência e não duplica. Resposta perdida de escrita segue o mesmo princípio. Um teste abre um novo processo Node, recupera a pendência persistida e comprova a unicidade.

Não há tarefa automática de recuperação nesta etapa: é uma ação explícita do gestor. Pendências com falhas persistentes exigem investigação; não são descartadas. Lotes repetidamente bloqueados por dados inconsistentes precisam de manutenção.

### Trava após falha de processo ou escrita desconhecida

Resgates, ajustes e alterações de regra reutilizam `comTravaAgenda`. Não existe TTL que possa liberar um escritor ainda ativo. Falha desconhecida mantém a trava; isso favorece consistência, mas pode interromper escritas de agenda e fidelidade até manutenção.

Use o procedimento já documentado em [Etapa 5](etapa-5.md), com `backend/scripts/recuperar-agenda.js`: pare todos os escritores, inspecione o token atual, confira o extrato/configuração da operação de resultado desconhecido e execute a recuperação explícita com o token inspecionado. Não apague a trava manualmente enquanto houver processos escrevendo.

A recuperação da agenda reconstrói reservas a partir dos agendamentos persistidos e libera somente a trava que possui. Não remove movimentos nem reverte resgates. Depois, repetir a referência original do resgate retorna a operação persistida. O teste de resposta perdida após débito comprova esse comportamento. Uma configuração já persistida é identificada pela versão; deve ser recarregada antes de nova edição.

As garantias pressupõem todos os escritores usando esta versão da API e os índices presentes. Scripts externos que alterem diretamente o extrato, versões ou a trava não participam dessa proteção. Não se promete atomicidade multidocumento.

## Models, índices e inicialização

| Model | Índices relevantes |
| --- | --- |
| ProgramaFidelidade | único `{barbearia, versao}`; consulta `{barbearia, vigenteDesde:-1}` |
| MovimentoFidelidade | único `referencia`; único parcial `agendamento` quando `tipo=credito`; extrato `{barbearia, cliente, data:-1, _id:-1}`; saldo `{cliente, barbearia}` |
| Agendamento | novo `{barbearia, fidelidade.estado, concluidoEm}`; demais índices preservados |

`server.js` aguarda `inicializarFidelidade()` antes de abrir a porta HTTP. Essa função aguarda `createIndexes()` dos dois models novos, sem apagar índices ou migrar documentos. Se a criação falhar, a API não inicia aceitando operações sem unicidade. A inicialização normal poderá criar as coleções/índices declarados; isso não foi executado no banco real durante esta etapa.

## Autorização e endpoints

Todos os endpoints abaixo ficam sob a autenticação existente. Recepção não recebe acesso ao módulo nesta etapa.

| Método e caminho em `/api/fidelidade` | Permissão e finalidade |
| --- | --- |
| GET `/unidades` | Cliente: nomes/status das unidades; gestor: suas unidades; profissional: seu vínculo. Lista paginada. |
| GET `/:unidade/minha` | Cliente autenticado: somente seu saldo/extrato. Não aceita ID de outro cliente. |
| GET `/:unidade/programa` | Gestor/profissional autorizado: configuração; pendências apenas para gestor. |
| PUT `/:unidade/programa` | Gestor da unidade: nova versão validada. |
| GET `/:unidade/participantes` | Equipe autorizada: nome, saldo e versão, paginados. |
| GET `/:unidade/movimentos` | Equipe autorizada: extrato da unidade, paginado. |
| POST `/:unidade/resgates` | Gestor/profissional da unidade: uso de benefício. |
| POST `/:unidade/ajustes` | Gestor da unidade: correção justificada. |
| POST `/:unidade/recuperar` | Gestor da unidade: lote de até 50 pendências. |

Consultas paginadas usam 20 registros por padrão e no máximo 50. O extrato ordena data decrescente e ID como desempate. Respostas não expõem endereço, telefone, credenciais ou detalhes internos de MongoDB. O responsável é persistido para auditoria, mas não divulgado ao cliente.

Os endpoints existentes de conclusão passam a registrar a pendência. A exclusão administrativa de atendimento concluído retorna 409 para preservar a origem do crédito e a recuperação. Autorização, expediente, timezone/DST, reservas e regras de transição existentes permanecem.

## Frontend e responsividade

A rota `/fidelidade` é carregada sob demanda. A Home do cliente oferece **Minha Fidelidade**; o sidebar da gestão/profissional oferece **Fidelidade**.

- `FidelidadePage`: unidades paginadas, seleção e divisão de interface conforme papel.
- `MinhaFidelidadeComponent`: saldo, meta, progresso, recompensas disponíveis, histórico e carregar mais. Não envia identidade de cliente. Bloqueia requisições duplicadas e deduplica itens por ID ao acrescentar páginas.
- `GestaoFidelidadeComponent`: regras versionadas, participantes, confirmação/cancelamento de resgate, ajustes justificados, recuperação e extrato paginado. Profissional não recebe controles administrativos.
- `ExtratoFidelidadeComponent`: apresentação compartilhada de crédito, resgate e ajuste. Datas persistidas em UTC são exibidas no horário local do navegador, explicitamente identificado.
- `FidelidadeService`: contratos tipados e chamadas HTTP. Reutilizados `AuthService`, guard e `ConfirmacaoService`.

Verificação visual em 390, 768 e 1280 px, com build Angular e backend reais conectados exclusivamente a MongoDB descartável. Foram verificados cliente/gestão, troca de unidade, barra de progresso, recompensa, carregar mais até o fim, programa inativo, vazio, loading, falha controlada de API, alteração/salvamento de regra, participantes, ajuste, cancelamento e confirmação de resgate e recuperação.

Na primeira inspeção de 390 px, a largura herdada do layout somada ao padding produzia overflow. A página recebeu `box-sizing: border-box` e largura delimitada. A nova inspeção confirmou `scrollWidth == clientWidth` nos três tamanhos, sem esconder o problema com `overflow-x:hidden`.

No fluxo integrado de teste: cancelar manteve 13 pontos; confirmar descontou 10, deixando 3; ajuste justificado de +2 levou a 5; recuperação de um crédito levou a 6. O cliente passou a consultar os mesmos 6 pontos e outra unidade continuou com saldo zero. Foram preservados os créditos de versão anterior após salvar nova regra.

## Testes e regressões

- Backend: **184 testes aprovados**, preservando os 156 anteriores. Cobertura de estados elegíveis, índices reais, créditos concorrentes, falhas antes/depois da escrita, recuperação em processo novo, versões, isolamento de unidade, resgate suficiente/insuficiente/concorrente, ajustes, histórico paginado, projeções mínimas, autorização HTTP, preservação de concluídos e inicialização dos índices.
- Frontend: **93 testes aprovados**, preservando os 72 anteriores. Cobertura do portal, progresso, recompensas, inativo/vazio/loading/erro, paginação, troca de unidade, configurações, permissões visuais, confirmação/cancelamento, referência de ajuste, recuperação e contratos HTTP.
- TypeScript da aplicação e dos testes: `--noEmit`, aprovados separadamente.
- Build Angular aprovado; aviso conhecido de bundle inicial acima de 500 kB mantido, sem alterar o orçamento. Módulo de fidelidade em chunk sob demanda.
- Regressões das Etapas 4–6 verificadas pelas suítes completas: fluxo multiunidade, profissionais filtrados, horários, expediente/DST, conflitos do profissional/cliente, concorrência, remarcação, histórico, legados, identidade do gestor-profissional, agenda pessoal, autorização e iniciar/concluir.
- Não há script de lint definido no projeto. Nenhuma validação foi desativada e nenhum teste anterior foi removido.

`backend/support/mongoIsolado.js` inicia seu próprio mongod em loopback, porta e diretório temporários, sem carregar `.env` nem aceitar URI externa. Ao terminar, encerra o processo e remove seu diretório. O executável padrão no Windows é MongoDB Server 8.3; para outra instalação, configure `MONGOD_TEST_BINARY` com o caminho do executável. Em outros sistemas, usa `mongod` no PATH. Isso é requisito de execução da integração, não uma dependência npm nova.

## Arquivos principais

Backend: `models/ProgramaFidelidade.js`, `models/MovimentoFidelidade.js`, `models/Agendamento.js`, `services/fidelidade.js`, `services/inicializarFidelidade.js`, `services/operacoesAgenda.js`, `controllers/fidelidadeController.js`, `controllers/agendamentoController.js`, `routes/fidelidadeRoutes.js`, `src/app.js`, `server.js`, testes de fidelidade/inicialização e fixtures em `support/`.

Frontend: `services/fidelidade.service.ts`, `pages/fidelidade/` (página, componentes, HTML, SCSS e testes), `app.routes.ts`, `app.html` e `cliente-portal.page.ts/html`. Autenticação, models de Cliente/Barbearia/Barbeiro/Serviço e o formulário de agendamento foram reaproveitados.

## Como executar e testar manualmente

Mantenha a configuração de ambiente existente localmente, sem versionar `.env`. No backend, execute `npm run dev`; em outro terminal, no frontend, `npm start`. Não é necessário executar seed ou migração.

Para testar operações de escrita, utilize uma base de desenvolvimento isolada:

1. Como gestor, abra Fidelidade, selecione sua unidade, ative o programa e salve as regras.
2. Como profissional vinculado, inicie e conclua um atendimento dessa unidade pelo fluxo existente.
3. Como cliente desse atendimento, abra Minha Fidelidade e confira saldo/extrato. Troque de unidade e confirme a separação.
4. Na gestão, confira participantes e, quando houver saldo, abra Confirmar resgate. Cancele e confira a preservação; depois confirme e confira o débito único.
5. Faça um ajuste com justificativa; confira seu registro no extrato.
6. Em ambiente isolado com falha simulada, confira que conclusão continua válida e a pendência pode ser reprocessada. Use os testes automatizados para falhas de escrita/concorrência, sem provocar falhas no banco real.

Execute cada verificação separadamente: `npm test` no backend; `npm test -- --watch=false`, `npx tsc --noEmit -p tsconfig.app.json`, `npx tsc --noEmit -p tsconfig.spec.json` e `npm run build` no frontend.

## Compatibilidade e limitações

- Legados sem unidade não recebem unidade inventada nem créditos automáticos. Conclusões antigas sem marcador também não são retrocreditadas. Continuam legíveis na agenda/histórico existente.
- Pontos não expiram nesta etapa. A disponibilidade de recompensa usa a configuração atual; não há emissão de cupom nem integração financeira.
- A trava é global e reduz paralelismo entre unidades. Falhas raras de processo/escrita desconhecida exigem manutenção explícita, sem liberação insegura por tempo.
- A recuperação de créditos é manual e limitada por lote; não há worker agendado. Falhas persistentes são preservadas e devem ser investigadas.
- Paginação por offset pode deslocar itens quando novos movimentos chegam entre consultas. O cliente deduplica, mas uma visão estável por cursor/snapshot é melhoria futura.
- Configuração temporal pressupõe relógio consistente nos processos da API. Não houve migração de datas ou criação de mecanismo de relógio distribuído.
- Não foi feita revisão global dos endpoints administrativos legados fora deste escopo. O aviso de bundle e o modelo de autenticação existente continuam como limitações anteriores.

## Explicação didática

A conclusão é um fato do atendimento; o crédito é uma consequência recuperável. Guardar a pendência junto ao fato evita perdê-la quando a API cai. O extrato guarda o que aconteceu, e o saldo é uma soma, evitando manter dois valores que possam divergir. Índices únicos resolvem repetição de crédito, enquanto a trava serializa decisões que podem diminuir saldo. Angular apresenta essas informações, mas a decisão de creditar, resgatar ou autorizar pertence sempre ao backend.
