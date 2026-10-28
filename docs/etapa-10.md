# Etapa 10 — Qualidade, segurança e preparação para o TCC

Validação final: 28/10/2026. Esta etapa evolui a aplicação existente; não inicia a Etapa 11. Nenhum seed, migration ou teste de escrita foi executado no banco real.

## Diagnóstico e decisões

Na retomada, `main` e `origin/main` estavam em `3994f0a` (Etapa 9). As alterações da Etapa 10 estavam no working tree, sem commits. A configuração de analytics em `frontend/angular.json` era preexistente e foi preservada fora dos commits.

| Prioridade | Problema comprovado | Correção e arquivos principais |
| --- | --- | --- |
| Alta | Credenciais e segredo padrão; validação insuficiente de sessão | `credenciais.js`, `autenticacao.js`, `server.js`, login Angular: configuração explícita, hash, expiração e limite de tentativas |
| Alta | Consultas administrativas globais | `escopoAdministrativo.js`, controllers de agendamentos/clientes: escopo de unidade derivado da sessão |
| Alta | Edição de identidade compartilhada e exclusão destrutiva | `Cliente.cadastradoPor`, controle de edição, proteção de histórico em clientes e serviços |
| Média | Dependências com avisos conhecidos | Lockfiles atualizados; auditorias finais sem vulnerabilidades conhecidas |
| Média | Carregamento inicial de todas as páginas | `app.routes.ts`: carregamento sob demanda preservando guards |
| Média | Diálogo sem gerenciamento nativo de foco e texto de exclusão no cancelamento | Diretiva `DialogoAcessivelDirective`, diálogo nativo, texto específico e testes |
| Média | Rótulos de cadastro e contraste de botão do cliente | Associação label/input, mensagens acessíveis, foco visível e botão com fundo mais escuro |

O baseline foi 242 testes backend e 137 frontend. Mantivemos Express/Mongoose, Angular, autenticação por sessão assinada e os serviços das Etapas 4–9. Não foi criado outro sistema de usuários, agenda ou financeiro.

## Autenticação e configuração

`server.js` valida a configuração antes de conectar ao MongoDB. São obrigatórios `AUTH_SECRET` com pelo menos 32 caracteres e ao menos uma conta válida. Não existe fallback de segredo ou conta. Falhas de inicialização produzem mensagem genérica, sem URI, senha ou stack trace.

Os prefixos existentes são `ADMIN`, `RECEPCAO`, `BARBEIRO` e `CLIENTE`. Para cada conta, configure `<PREFIXO>_EMAIL` e `<PREFIXO>_PASSWORD_HASH`. O hash usa scrypt, salt aleatório de 16 bytes e resultado de 64 bytes; a comparação é feita com `timingSafeEqual`. Não publique os hashes. Em produção (`NODE_ENV=production`), senha em texto não substitui hash. Somente no desenvolvimento é aceita uma senha explicitamente fornecida por `<PREFIXO>_PASSWORD`; nunca há valor padrão.

O perfil principal continua na sessão. Gestor-profissional utiliza a mesma identidade/e-mail e o vínculo profissional explícito da Etapa 6. Configurar o mesmo e-mail em duas contas de perfis distintos é rejeitado; não é necessário duplicá-lo.

Tokens continuam assinados por HMAC, com validade de 8 horas. A verificação rejeita assinatura adulterada, estrutura inválida, expiração inválida/vencida, perfil desconhecido e campos temporais fora do limite. Respostas de autenticação usam `no-store`. Login valida tipos e tamanho de entrada e limita 20 tentativas por IP em 15 minutos, retornando 429 e `Retry-After`. O mapa é limitado; `X-Forwarded-For` não é aceito como identidade arbitrária do cliente.

### Preparar acesso sem imprimir segredos

O script `backend/scripts/preparar-acesso.js` não lê `.env` e não acessa MongoDB. Ele recebe as contas pelo ambiente, gera segredo e hashes em `.env.acesso` (ignorado pelo Git), e nunca sobrescreve arquivo existente. Exemplo PowerShell, dentro de `backend`, usando uma identidade fictícia:

```powershell
$env:ADMIN_EMAIL = 'gestor@example.test'
$senhaOperador = Read-Host 'Senha da conta (12 a 256 caracteres)' -AsSecureString
$env:ADMIN_PASSWORD = [System.Net.NetworkCredential]::new('', $senhaOperador).Password
try { node scripts/preparar-acesso.js }
finally { Remove-Item Env:ADMIN_PASSWORD -ErrorAction SilentlyContinue }
```

Para gerar outras contas no mesmo arquivo, forneça seus pares EMAIL/PASSWORD antes de executar o script. Proteja o arquivo com as permissões do sistema operacional. Ele não é carregado automaticamente. Não cole seu conteúdo em tickets, relatórios ou commits. Em produção, mantenha segredos em configuração protegida do serviço e remova variáveis de senha em texto.

Para execução local com o arquivo gerado:

```powershell
# backend: MONGODB_URI e demais configurações existentes devem estar preparadas pelo operador.
node --env-file=.env.acesso server.js
```

O `server.js` continua carregando a configuração local existente via dotenv. Variáveis já fornecidas pelo processo têm precedência. `npm run dev` continua disponível quando a configuração explícita está no ambiente/local apropriado. Em outro terminal, dentro de `frontend`, execute `npm start`. Não executamos esses comandos contra o banco real durante a validação.

## Autorização administrativa e dados compartilhados

- Agendamentos administrativos são filtrados pelas unidades autorizadas ao e-mail da sessão. Detalhe e seleção de cliente também são validados no backend.
- Legados sem unidade permanecem sem unidade: leitura administrativa considera o profissional atualmente vinculado a uma unidade autorizada. Não é atribuído um valor persistido fictício.
- Clientes visíveis são os cadastrados pelo operador ou relacionados aos atendimentos de suas unidades. Sem unidade autorizada, não há acesso global.
- `Cliente.cadastradoPor` é opcional e oculto por padrão. Cadastros antigos não recebem proprietário inventado. Cadastro compartilhado/legado é consultável quando autorizado, mas somente o criador pode editar pelo formulário administrativo. O e-mail de identidade não pode ser trocado nesse formulário. Observações privadas não são expostas a outro operador; `podeEditar` orienta a interface sem substituir a autorização backend.
- Exclusão de cliente com agendamento, assinatura ou movimento de fidelidade é recusada. Exclusão de serviço utilizado por atendimento/plano é recusada; deve-se desativá-lo. As verificações de exclusão usam a trava existente para coordenar operações da aplicação.
- Serviços continuam sendo um catálogo global. Para não fingir isolamento por unidade inexistente no schema, somente o admin explicitamente indicado em `CATALOGO_ADMIN_EMAIL` pode modificar esse catálogo compartilhado. Recepção conserva leitura e suas operações de unidade, mas não altera o catálogo global. Sem responsável configurado, escrita é negada.
- Profissionais, assinaturas, fidelidade e dashboard reutilizam suas verificações de identidade/unidade. Os testes existentes e os novos testes HTTP confirmam acesso negado entre unidades e perfis inadequados.

Endpoints alterados: autenticação `/api/auth/login` e middleware de sessão; listagem/detalhe/criação/alteração de `/api/agendamentos`; CRUD de `/api/clientes`; mutações de `/api/servicos`. Rotas pessoais e regras de negócio existentes continuam em seus serviços. JSON tem limite de 20 kB e não aceita corpo comprimido; erros de validação, CastError, CORS e payload têm respostas seguras.

As listagens administrativas legadas de clientes/agendamentos retornam no máximo 500 registros; acima disso respondem 422 explicitamente, sem truncamento silencioso. A paginação completa dessas telas é uma melhoria futura. As consultas pessoais, histórico, fidelidade e assinaturas continuam usando seus limites/paginação existentes.

## Desempenho e dependências

Páginas passaram a usar `loadComponent`; login e guards permanecem disponíveis na entrada. O build final reduziu o bundle inicial de **584,47 kB para 374,35 kB** (210,12 kB, aproximadamente 36%). Transferência estimada: 97,77 kB. Não aumentamos budgets para esconder avisos. A primeira visita a cada página carrega seu chunk.

Angular framework/compiler ficou em 22.2.3; CLI/build em 22.2.4. O lockfile resolve Vitest 4.1.12 e há override explícito de Vite 8.3.5 para a correção de segurança. Backend recebeu atualizações transitivas compatíveis, incluindo body-parser, proxy-addr e qs. Nenhuma biblioteca de aplicação nova foi adicionada. Auditorias npm completas: zero vulnerabilidades conhecidas nos dois projetos na data desta validação; isso não substitui auditorias futuras ou pentest.

## Acessibilidade e verificação visual

O diálogo global usa `<dialog>.showModal()`, título/descrição associados, foco inicial na ação segura, Escape para fechar e restauração do foco ao acionador. O navegador mantém o restante da página inerte enquanto o modal está aberto. A confirmação concorrente não substitui um pedido ainda aberto. Foi verificado com teclado: Tab chega à confirmação; Escape e Cancelar preservam a reserva; Enter em Confirmar cancelamento efetua somente a ação explícita.

O cancelamento agora diz **“Confirmar cancelamento”** e **“O histórico permanecerá registrado”**. A reserva cancelada foi conferida no histórico. Outros diálogos mantêm seus textos próprios. Labels do cadastro foram associados aos campos; foco visível e preferência de movimento reduzido foram adicionados. O botão principal do cliente usa cor mais escura para melhorar contraste.

Em 390, 768 e 1280 px foram inspecionados login, cadastro administrativo, Home, formulário de agendamento, Agenda/histórico do cliente, Minha Agenda, Minha Fidelidade, Meus Planos, gestão de fidelidade/assinaturas e dashboard. Não foi observado overflow horizontal indevido nas telas verificadas. O cadastro final teve zero campos sem label/aria-label na verificação DOM. Foram observados estados vazios, loading e erro controlado sem stack trace. Ações de iniciar/concluir e atualização de lista foram exercitadas com dados fictícios. Isto é uma auditoria direcionada, **não uma certificação WCAG integral**; leitores de tela reais e uma matriz completa de navegadores continuam como melhoria.

Capturas locais de evidência foram mantidas fora do repositório. A validação usa o build Angular e a API Express reais conectados somente a MongoDB descartável; não intercepta respostas para simular sucesso das regras de negócio.

## Demonstração reproduzível e isolada

Arquivos: `backend/scripts/demo-tcc.js`, `backend/support/dadosDemonstracao.js` e helper existente `mongoIsolado.js`. O runner não carrega `.env`, não aceita URI externa e inicia seu próprio mongod em loopback/porta livre/diretório temporário. A preparação exige banco vazio, host local e nome de teste esperado. Serve o build e a API em `127.0.0.1`, sem publicar na rede. Não chama seed do projeto.

Pré-requisitos: Node compatível com as versões instaladas, `npm ci` em cada pasta, `mongod` instalado. No Windows o helper usa `C:/Program Files/MongoDB/Server/8.3/bin/mongod.exe`; outra instalação pode ser indicada por `MONGOD_TEST_BINARY` (caminho do executável local). No Linux usa `mongod` do PATH. O build pode precisar de internet para as fontes externas já utilizadas pelo projeto.

Execute primeiro, dentro de `frontend`:

```powershell
npm ci
npm run build
```

Depois, dentro de `backend`:

```powershell
npm ci
$senhaDemo = Read-Host 'Senha temporária da demonstração (12 a 256 caracteres)' -AsSecureString
$env:DEMO_PASSWORD = [System.Net.NetworkCredential]::new('', $senhaDemo).Password
$env:DEMO_PORT = '4321'
try { npm run demo:tcc }
finally { Remove-Item Env:DEMO_PASSWORD -ErrorAction SilentlyContinue }
```

Abra `http://127.0.0.1:4321/_demo`. Contas fictícias: `admin@demo.example.test`, `recepcao@demo.example.test`, `barbeiro@demo.example.test` e `cliente@demo.example.test`, com a senha temporária fornecida pelo operador. Não existe senha fixa no código. O runner produz hashes em memória e não grava credenciais no projeto.

São criadas três unidades identificadas como DEMONSTRAÇÃO, profissionais (incluindo o gestor-profissional), clientes fictícios, serviço, cinco atendimentos concluídos, um resgate, um atendimento pronto para iniciar e um legado cancelado sem unidade. Há plano publicado, assinatura ativa de Carla e solicitação pendente de Pedro; João pode solicitar seu próprio plano. Fidelidade e dashboard derivam desses registros e dos serviços reais, não de valores fixos na interface.

`/_demo?modo=lento` atrasa GETs para apresentar loading; `modo=erro` retorna erro controlado; `modo=normal` restaura a API. Esses controles existem somente no runner local, não no servidor normal. Recarregue a tela desejada após mudar o modo.

Ctrl+C dispara desconexão, encerra somente o processo mongod criado pelo helper e remove somente seu diretório temporário. Encerramento abrupto do sistema/processo pode impedir o handler; nesse caso inspecione o PID/caminho temporário específico antes de limpar, nunca encerre todos os mongod nem remova diretórios do banco real. Cada nova execução inicia dados novos. Não há migrations automáticas.

## Roteiro sugerido para apresentação (10–15 minutos)

1. Apresentar BarberClub: Angular → API Express autenticada → MongoDB; unidades e perfis separados.
2. Mostrar login e explicar contas explícitas, hash, sessão expirada e permissões backend.
3. Como cliente, pesquisar unidade e usar “Agendar nesta unidade”.
4. Selecionar serviço, profissional, data futura e horário; confirmar e consultar Agenda. Mostrar remarcação/cancelamento sem apagar histórico.
5. Entrar como profissional e abrir Minha Agenda de hoje. Usar o atendimento previamente preparado para início (não iniciar antecipadamente a reserva futura recém-criada).
6. Iniciar e concluir; distinguir `confirmado`, `em_atendimento` e `concluido`.
7. Voltar ao cliente e consultar pontos/extrato; explicar crédito único, pendência recuperável e saldo derivado de movimentos.
8. Mostrar planos, solicitar assinatura de João e, como gestor, registrar pagamento manual fictício. Mostrar também exemplos iniciais ativo/pendente. Não há gateway nem cobrança real.
9. Abrir dashboard, trocar unidade/período e mostrar unidade sem movimento. Indicadores vêm dos registros.
10. Encerrar com testes, isolamento por unidade, concorrência, compatibilidade de legados e limites conhecidos. Demonstrar `modo=erro` e restaurar normal se houver tempo.

## Testes finais e regressão

Executados separadamente, sem banco real:

| Verificação | Resultado |
| --- | --- |
| Backend `npm test` | **274 aprovados**, zero falhas/pulados |
| Frontend `npm test` | **144 aprovados**, 14 arquivos |
| `tsc --noEmit -p tsconfig.app.json` | Aprovado |
| `tsc --noEmit -p tsconfig.spec.json` | Aprovado |
| Frontend `npm run build` | Aprovado, 374,35 kB inicial |
| Backend `npm run test:e2e` | **6 aprovados** (também incluídos nos 274) |
| Backend `npm audit` | Zero vulnerabilidades conhecidas |
| Frontend `npm audit` | Zero vulnerabilidades conhecidas |

No frontend, o executável TypeScript local no PowerShell é `.\node_modules\.bin\tsc.cmd`. Não há script de lint definido; não foi desativada validação para ocultar problemas.

O E2E HTTP (`backend/test/tcc.e2e.test.js`) autentica os quatro perfis, escolhe unidade/serviço/profissional/horário, cria reserva, rejeita conflito, inicia/conclui, verifica crédito único, solicita plano, registra pagamento administrativo e confere benefícios/dashboard. O avanço do relógio para atender uma reserva futura ocorre **somente no teste**, nunca no produto ou banco real.

As suítes mantêm cobertura das Etapas 4–9: seleção por unidade e duração; expediente/timezone/DST; sobreposição de cliente/profissional; concorrência e recuperação de trava; remarcação preservando original; histórico legado; gestor-profissional e transições; crédito/resgate idempotentes; assinaturas/benefícios; dashboard por unidade/período. Novos testes HTTP em `segurancaAdministrativa.test.js` cobrem isolamento de agenda/clientes, catálogo global, histórico, CORS, tamanho de JSON, IDs inválidos e cabeçalhos. `seguranca.test.js` cobre configuração, produção, hash, sessão e throttling. Testes Angular cobrem login e diálogos, incluindo ausência de chamada de cancelamento ao desistir.

## Limitações restantes

- Autenticação ainda é a arquitetura acadêmica de contas configuradas por perfil; não há cadastro público, recuperação de senha, MFA, revogação individual ou gestão completa de contas. A configuração segura agora é obrigatória e pode exigir preparação pelo operador antes de iniciar uma instalação antiga.
- Throttling é por processo/IP, reinicia com o processo e não é distribuído. Implantação atrás de proxy exige política explícita de proxy, HTTPS e revisão operacional; não habilitamos confiança irrestrita em headers.
- Clientes legados não recebem proprietário automaticamente e e-mails históricos duplicados não foram migrados. Administração de identidades compartilhadas exige revisão explícita.
- Catálogo de serviços continua global com responsável explícito. Listagens administrativas legadas acima de 500 precisam da futura paginação dessas telas.
- MongoDB standalone mantém as garantias e recuperação explícita das etapas anteriores, sem transações multidocumento. Recuperação de trava exige seguir a documentação e interromper escritores; não há expiração insegura introduzida nesta etapa.
- Sem gateway financeiro, sem geocodificação obrigatória, sem distância inventada e sem declaração de conformidade WCAG integral.
- Auditoria de dependências é uma fotografia temporal. Fontes externas, backup, TLS, observabilidade, proteção distribuída e testes de carga precisam de preparação antes de uso público.

## Explicação didática

O Angular apresenta os dados e envia o token; a API resolve identidade e unidades permitidas, valida a operação e consulta/grava no MongoDB. Ocultar um botão não autoriza nada por si só. Os novos filtros fecham consultas globais sem duplicar dados. O diálogo nativo melhora a interação; os testes verificam que desistir não envia uma alteração. O ambiente demonstrativo usa exatamente essa comunicação, com um banco descartável, permitindo explicar e repetir o TCC sem tocar os registros reais.
