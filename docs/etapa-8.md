# Etapa 8 — Planos e assinaturas

## Escopo e arquitetura

Esta etapa acrescenta planos por unidade ao Angular/Express/Mongoose existente. Não recria autenticação, agenda ou fidelidade. O MongoDB é standalone: não são utilizadas transações multidocumento, Redis ou filas. Nenhuma dependência foi adicionada. Não foram executados seed, migration ou escritas de teste no banco real.

Na retomada, o HEAD era `4b5f997` (final da Etapa 7), sem commits da Etapa 8. Models, serviços, APIs, interfaces e testes estavam no working tree e foram preservados. A alteração preexistente de analytics em `frontend/angular.json` não pertence à entrega.

Fluxo: componentes Angular → API autenticada → autorização por identidade/unidade → serviços de domínio → documentos e índices MongoDB. O frontend apresenta ações e feedback; valores, permissões, transições e limites são validados no backend.

## Persistência e índices

| Model | Responsabilidade e proteção principal |
| --- | --- |
| `ServicoUnidade` | Vínculo explícito do serviço global existente com a unidade; índice único unidade/serviço. Não duplica o serviço nem muda o catálogo legado de agendamento. |
| `Plano` | Versões imutáveis de nome, preço em centavos BRL, descrição e benefícios por serviço; índice único família do plano/versão. |
| `Assinatura` | Contrato com snapshots da versão, preço, benefícios e timezone; índice parcial único cliente/unidade enquanto aberta e referência única cliente/solicitação. |
| `PeriodoAssinatura` | Competência e pagamento manual no mesmo documento atômico; índices únicos assinatura/início e unidade/referência de pagamento. Guarda revisão anterior e estado de aplicação para retomada. |
| `EventoAssinatura` | Comando administrativo durável, motivo, autor, revisão e aplicação; referência única por unidade. |
| `ConsumoAssinatura` | Extrato de utilização com unidade, cliente, serviço, período e regra de fidelidade capturada; agendamento único impede segundo consumo. |

`Agendamento.cobertura` é opcional: aponta para assinatura/período e indica selecionado, pendente, consumido, divergente ou avulso. `ProgramaFidelidade.assinaturaGeraPontos` é opcional, com default `false`. Documentos antigos continuam legíveis; nenhum contrato, unidade ou consumo é inventado para eles.

`inicializarAssinaturas()` aguarda `createIndexes()` dos seis models antes de o servidor aceitar requisições. Não usa `syncIndexes`, não remove índices nem corrige dados automaticamente. Se os índices necessários não puderem ser criados, a inicialização falha em vez de operar sem a garantia de unicidade.

## Planos, contratos e pagamentos

O gestor vincula serviços já cadastrados e cria um plano com quantidades por período. Editar ou desativar cria uma nova versão. Contratos existentes mantêm suas condições; aumentar preço ou alterar benefícios não modifica contratos anteriores.

O cliente solicita explicitamente um plano da unidade. A identidade vem da sessão, nunca de um ID de cliente enviado pelo formulário. A solicitação cria um contrato `pendente`, sem liberar benefícios. Uma referência idempotente permite repetir uma solicitação cuja resposta se perdeu. Não é permitida outra assinatura aberta do mesmo cliente na mesma unidade.

O gestor confirma um pagamento **manual**, no valor integral exato do contrato. Valores parciais, excedentes, métodos desconhecidos e campos arbitrários são recusados. Métodos: dinheiro, PIX presencial, cartão presencial ou outro. Não se armazenam número de cartão, CVV ou dados bancários. O registro contém valor esperado/confirmado, data, método, referência e responsável.

Pagamento e período são gravados juntos; depois um evento durável aplica a ativação ou renovação usando revisão otimista. A mesma referência não cria outro pagamento. Referência reutilizada com conteúdo diferente retorna conflito. Uma revisão antiga impede duas renovações concorrentes de avançarem o contrato.

## Períodos e transições

Os períodos são mensais, com início inclusivo e fim exclusivo. São calculados no timezone capturado da unidade, sem depender do fuso do processo Node. O dia âncora é preservado: 31/janeiro → último dia de fevereiro → 31/março. Ano bissexto e meia-noite inexistente por DST são tratados pelo serviço de períodos e utilitários de tempo existentes.

A primeira competência começa hoje na unidade. A renovação começa no fim da última competência, ou hoje se houve interrupção. É possível registrar manualmente o pagamento da próxima competência antes de seu início; não há cobrança nem renovação automática. Benefícios não utilizados não acumulam e não migram entre unidades/períodos.

Transições:

- `pendente` → `ativa`, mediante pagamento integral; ou → `cancelada` pelo gestor.
- `ativa` → `suspensa` ou `cancelada`, com justificativa.
- `suspensa` → `ativa` apenas com período pago vigente; ou → `cancelada`.
- `cancelada` é terminal e preserva histórico.
- `expirada` é uma apresentação derivada de contrato ativo sem período pago vigente, não um status persistido adicional.

O cliente solicita cancelamento; o gestor o confirma. Suspender/cancelar não apaga pagamentos ou consumos e não executa estorno financeiro.

## Agendamento e consumo

O fluxo Barbearia → Serviço → Profissional → Data → Horário continua existente. Após escolher horário, o cliente pode consultar e selecionar explicitamente cobertura. Falha nessa consulta não impede agendamento avulso. Remarcação e alterações do contexto limpam a cobertura e exigem nova seleção.

Reservar, confirmar, iniciar e cancelar não consomem benefício. Na conclusão, sob a trava já existente, o backend valida cliente, unidade, serviço, período pago e quantidade restante, capturando a decisão no próprio agendamento concluído. A conclusão deve estar dentro do período selecionado. O consumo é processado depois, sem desfazer o atendimento caso essa etapa falhe.

O saldo de benefícios é quantidade contratada menos registros de consumo. Não existe contador paralelo. O índice único por agendamento e a serialização da verificação/gravação impedem duplicidade e consumo além do limite. Reservas não bloqueiam cotas antecipadamente: duas reservas podem disputar o último benefício, mas apenas uma conclusão pode consumi-lo; a outra vira divergência administrativa.

## Fidelidade

A infraestrutura da Etapa 7 foi reutilizada. Atendimentos cobertos não geram pontos por padrão. O gestor pode habilitar explicitamente essa regra na configuração versionada de fidelidade.

A decisão e a versão vigentes na conclusão são capturadas; uma edição posterior não recalcula o histórico. Enquanto a cobertura estiver pendente ou divergente, o crédito de fidelidade permanece pendente. Após consumo confirmado, a regra capturada determina crédito ou descarte. A referência única por atendimento continua impedindo crédito duplicado.

Um gestor pode resolver uma divergência sem consumo como atendimento avulso, com justificativa e registro no histórico. Isso não efetua cobrança. A fidelidade poderá então ser processada pelas regras de atendimento avulso.

## Concorrência e recuperação

Reutiliza-se `comTravaAgenda`, com token de operação persistente, sem TTL. Todos os escritores deste fluxo respeitam a mesma trava. Índices únicos e revisão do contrato complementam a serialização. Não se afirma atomicidade global entre coleções: operações incompletas são reconhecidas e reconciliadas.

1. **Pagamento gravado, ativação não aplicada:** o período preserva pagamento, revisão e ação. A reconciliação cria/reutiliza o evento, aplica a revisão uma vez e marca o período aplicado.
2. **Atendimento concluído, consumo falhou:** a pendência permanece no agendamento. A recuperação procura primeiro consumo existente; se a resposta anterior se perdeu, apenas finaliza a marcação, sem segundo débito.
3. **Condição de cobertura inválida:** fica divergente, visível ao gestor. Não libera pontos automaticamente. A revisão justificada como avulso é explícita.
4. **Processo cai segurando a trava ou escrita fica incerta:** a trava permanece. Não há expiração automática que permita um segundo escritor executar sobre uma operação ainda válida.

Para recuperar uma trava retida, um operador deve parar **todos os processos escritores**, inspecionar `node scripts/recuperar-agenda.js` no backend e usar a operação vigente com `--executar --operacao <token> --confirmar-escritores-parados`, conforme Etapa 5. O script valida/reconstrói reservas antes de liberar. Não apagar a trava manualmente em produção. Reiniciar os escritores somente após sucesso; então usar **Recuperar pendências** da unidade. A recuperação de assinaturas não contorna a trava.

O endpoint administrativo processa lotes limitados de períodos/eventos e consumos pendentes; repetir é seguro. Falhas continuam recuperáveis. A suíte inclui recuperação de pagamento por um novo processo Node conectado exclusivamente ao MongoDB descartável, comprovando que não depende de memória do processo anterior.

## API e autorização

Prefixo `/api/assinaturas`, protegido pela autenticação existente. Apenas cliente e admin entram neste módulo. Profissional e recepção não ganham permissão administrativa. Gestor é limitado às unidades autorizadas pelo vínculo existente; cliente lê apenas contratos da própria identidade.

| Rota após o prefixo | Uso |
| --- | --- |
| `GET /unidades` | Unidades permitidas, paginadas. |
| `GET/POST /:unidade/planos` | Catálogo / criação administrativa. |
| `PUT /:unidade/planos/:id` | Nova versão administrativa. |
| `GET/POST /:unidade/servicos` | Catálogo global com vínculos / vinculação administrativa. |
| `GET /:unidade/cobertura` | Cobertura pessoal para serviço e instante. |
| `GET/POST /:unidade/assinaturas` | Lista limitada ao escopo / solicitação pessoal. |
| `GET /:unidade/assinaturas/:id` | Detalhe autorizado. |
| `GET /:unidade/assinaturas/:id/periodos`, `/consumos`, `/eventos` | Históricos paginados independentemente. |
| `POST /:unidade/assinaturas/:id/cancelamento` | Pedido pessoal do cliente. |
| `POST /:unidade/assinaturas/:id/status` | Suspender, reativar ou cancelar, pelo gestor. |
| `POST /:unidade/assinaturas/:id/pagamentos` | Confirmação manual pelo gestor. |
| `GET /:unidade/pendencias` | Pendências da unidade administrada. |
| `POST /:unidade/recuperar` | Reprocessamento administrativo limitado. |
| `POST /:unidade/pendencias/:id/resolver` | Resolução justificada como avulso. |

Listagens reutilizam paginação, com limite máximo de 50. Campos permitidos são validados; erros técnicos não são apresentados ao usuário. O parâmetro opcional `assinatura` foi integrado à criação/remarcação existente; a configuração de fidelidade recebeu `assinaturaGeraPontos`.

## Frontend e principais arquivos

Rota lazy `/planos`: **Meus Planos** para cliente e **Planos e assinaturas** na gestão. `PlanosPage` seleciona unidade; `PlanosUnidadeComponent` apresenta catálogo, formulário de versões, assinantes e pendências; `AssinaturaDetalheComponent` apresenta benefícios, pagamento, transições e históricos. `AssinaturasService` concentra contratos HTTP tipados.

Arquivos centrais do backend: os seis models acima; `services/planos.js`, `assinaturas.js`, `periodosAssinatura.js`, `beneficiosAssinatura.js`, `inicializarAssinaturas.js`; `controllers/assinaturaController.js`; `routes/assinaturaRoutes.js`. Integrações pequenas em `operacoesAgenda.js`, `fidelidade.js`, controllers de portal/fidelidade, `app.js` e `server.js`.

O cabeçalho ganhou fundo escuro consistente, corrigindo texto claro sobre fundo claro. Os diálogos reutilizam a configuração existente de rótulos: Enviar solicitação, Registrar pagamento e Confirmar alteração. Não usam “Sim, excluir”. Erro de consulta não é apresentado como catálogo vazio.

## Testes e evidências

Baseline da Etapa 7: 184 backend e 93 frontend. Validação final da Etapa 8:

- Backend: **213 testes aprovados**, sem removidos, ignorados ou falhas.
- Frontend: **121 testes aprovados**, em 11 arquivos.
- TypeScript aplicação e testes: aprovados separadamente.
- Build Angular: aprovado; bundle inicial 579,91 kB, aviso conhecido acima de 500 kB. Módulo de planos carregado sob demanda.
- `git diff --check`: sem erros.

Novos testes: `assinaturas.test.js`, `periodosAssinatura.test.js`, `planos.spec.ts` e casos adicionais de agendamento. Cobrem contratos/versionamento, pagamentos insuficientes/excedentes/duplicados, renovação concorrente, consumo concorrente e idempotente, falhas/resposta perdida, retomada em outro processo, DST/virada de mês, autorização HTTP, cobertura opcional/remarcação e estados de interface. A suíte completa preserva as regressões das Etapas 4–7: multiunidade, expediente, conflitos cliente/profissional, trava, agenda pessoal, conclusão, histórico e fidelidade.

O sandbox inicialmente bloqueou conexões loopback do MongoDB (`EACCES`), cache temporário do Vitest (`EPERM`) e a fonte externa do build. As verificações foram repetidas com permissão apropriada; não foi alterada lógica de negócio para contornar essas restrições.

Validação visual com backend real e MongoDB **descartável**, usando dados fictícios: cliente e gestão em **390, 768 e 1280 px**, sem overflow horizontal (conteúdo igual à largura útil: 375/753/1265 px). Foram verificados catálogo, solicitação, separação por unidade, detalhes, benefícios, pagamento, renovação, suspensão/reativação, cancelamento, nova versão preservando contrato anterior, históricos, pendências, estado vazio, loading, erro e diálogos. Paginação também é coberta pelos testes de componentes/HTTP.

Capturas locais de evidência, fora do Git: `etapa8-cliente-{390,768,1280}.png` e `etapa8-gestao-{390,768,1280}.png`, na pasta de visualizações da sessão. O preview e seus dados não são parte do produto nem foram adicionados ao repositório.

## Como executar e testar manualmente

Com as dependências e configuração local já utilizadas pelo projeto, executar `npm run dev` em `backend` e `npm start` em `frontend`. O servidor cria/verifica os índices necessários na inicialização. Não é necessário executar seed ou migration.

Em ambiente de desenvolvimento isolado:

1. Como gestor, abra Planos e assinaturas, escolha a unidade, vincule um serviço e crie um plano.
2. Como cliente, solicite o plano. Confira estado pendente, sem benefícios liberados.
3. Como gestor, confirme o pagamento manual exato. Confira período e benefícios. Edite o plano e confirme que o contrato mantém a versão/preço anterior.
4. Como cliente, crie agendamento selecionando opcionalmente cobertura. Remarque e confira que a seleção é limpa.
5. Como profissional, inicie e conclua. Somente a conclusão deve gerar consumo; repetir não deve debitar novamente.
6. Consulte históricos, renove, suspenda/reative e solicite/confirme cancelamento. Em falhas simuladas apenas no ambiente isolado, use recuperação e confira ausência de duplicação.

Comandos separados de verificação: `npm test` no backend; `npm test -- --watch=false`, `npx tsc --noEmit -p tsconfig.app.json`, `npx tsc --noEmit -p tsconfig.spec.json` e `npm run build` no frontend. Os testes de integração usam o helper `mongoIsolado`, que exige o executável MongoDB local compatível e não lê a conexão real do projeto.

## Limitações e evolução futura

**Pagamentos online não estão implementados.** Não há checkout, gateway, webhook, débito automático, boleto ou PIX dinâmico. Campos opcionais de origem/provedor/referência externa preparam a evolução, mas não autorizam eventos externos. Um adaptador futuro deverá autenticar o provedor, validar assinatura do evento, valor/moeda e idempotência antes de confirmar pagamento.

Não há estorno, rateio, prorrata, upgrade automático, transferência de créditos ou acúmulo. Contratos expirados continuam abertos até renovação ou cancelamento explícito. A gestão pode registrar pagamentos administrativos mesmo sem cobrança integrada; precisa conferir o recebimento presencial.

A trava global prioriza consistência, limitando vazão e podendo exigir intervenção após queda de processo. A recuperação é explícita, não um worker automático. Benefícios não são reservados antecipadamente; conclusão fora do período ou indisponibilidade pode exigir resolução administrativa. Falha ao consultar a cobertura durante a conclusão gera divergência segura. Logs e observabilidade operacional poderão ser evoluídos sem expor dados pessoais. A Etapa 9 não foi iniciada.
