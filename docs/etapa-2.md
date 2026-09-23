# Etapa 2 — Barbearias e autorização da equipe

## O que mudou

- O model `Barbearia` mantém o endereço textual existente e recebe número, complemento, UF, CEP, coordenadas opcionais, abertura, fechamento, dias da semana, observações e timezone.
- Os defaults de expediente são 09:00–18:00, segunda a sábado, em `America/Sao_Paulo`. Esses defaults permitem ler documentos antigos; não representam uma auditoria do expediente real de cada unidade.
- `adminEmail` continua sendo o vínculo entre a identidade autenticada do gestor e sua unidade. Não foi criado outro usuário nem outro mecanismo de login.
- `recepcaoEmails` permite provisionar a recepção explicitamente por unidade, em vez de conceder acesso global à equipe. Esse campo e o responsável não são editáveis pela API de Minha Barbearia.
- A quantidade exibida é a contagem de profissionais ativos vinculados. Não há contador persistido independente.
- A tela Minha Barbearia foi adicionada ao menu do gestor, com formulário responsivo, carregamento, mensagens e estado vazio.
- A equipe agora é consultada e alterada somente dentro das unidades autorizadas, incluindo validação da unidade de destino em transferências.
- O login profissional não cria mais um barbeiro sem unidade. Exige cadastro ativo, vínculo com unidade ativa e identidade de e-mail não ambígua.
- Foi acrescentado `PATCH` ao CORS, pois os portais existentes já utilizam esse método.

## Comunicação entre as camadas

`MinhaBarbeariaPage` usa `BarbeariaService` para enviar HTTP autenticado. O middleware Express identifica a sessão. O controller consulta o MongoDB usando o e-mail autenticado como filtro de proprietário. Ao salvar, valida os tipos recebidos, a lista de campos editáveis e o documento Mongoose completo, incluindo regras entre campos. A escrita repete o filtro de proprietário e compara o `updatedAt` lido no início da requisição para detectar alterações concorrentes durante a validação.

Isso não é um bloqueio de edição de longa duração: duas abas que salvam sequencialmente ainda podem sobrescrever campos. O frontend não envia uma versão obtida no carregamento da página nesta etapa.

## Endpoints

| Método | Caminho | Permissão |
|---|---|---|
| GET | `/api/barbearias` | Gestor; retorna somente unidades com seu `adminEmail`, inclusive inativas |
| PUT | `/api/barbearias/:id` | Gestor responsável; ID válido e campos permitidos |
| GET/POST | `/api/barbeiros` | Gestor/recepção; limitados às respectivas unidades |
| GET | `/api/barbeiros/barbearias` | Apenas unidades ativas autorizadas |
| GET/PUT/DELETE | `/api/barbeiros/:id` | Profissional deve pertencer a uma unidade autorizada |

Uma unidade alheia retorna 404 na edição, sem revelar seus dados. Campos como `adminEmail`, `recepcaoEmails` e operadores MongoDB são recusados no formulário de edição da unidade. Não existe endpoint de criação ou de troca de responsável nesta etapa.

## Dados antigos e seed

Nenhuma migração nem seed foi executado na entrega. Os novos campos não exigem atualização em massa. O índice de `adminEmail` é declarado no schema; sua criação efetiva depende da configuração de índices do MongoDB ao iniciar a aplicação.

O seed mantém as três unidades de desenvolvimento existentes. Agora usa inserção condicional e não altera os campos nem os timestamps dos registros encontrados. Também não reassocia os primeiros barbeiros da base. A identificação dos registros de seed continua sendo nome da unidade/e-mail do profissional: renomear uma unidade de seed e executar novamente pode criar outra com o nome original.

Antes de usar uma base antiga, verificar os seguintes vínculos:

1. O `adminEmail` da unidade deve corresponder ao e-mail da conta gestora configurada.
2. A recepção deve constar em `recepcaoEmails` nas unidades autorizadas. Bases antigas sem esse campo terão equipe vazia para a recepção; não há liberação global como fallback.
3. O barbeiro autenticado deve ter um único cadastro ativo com seu e-mail e uma unidade ativa vinculada. Cadastros legados sem unidade ou com e-mails duplicados precisam de revisão explícita; não são consertados por escolha arbitrária.

Para uma base de desenvolvimento nova, `npm run seed:test` em `backend` insere as unidades de exemplo. O script não cria todas as contas de login, nem o perfil profissional da conta configurada. Não o execute esperando uma migração automática dos vínculos antigos.

## Gestor também profissional

`profissionalDaSessao` resolve o perfil profissional pelo mesmo e-mail da identidade autenticada e, para gestor, também verifica a administração da unidade. É a base para reutilizar o mesmo cadastro de profissional, sem outra conta. A habilitação da agenda e das ações do gestor no portal profissional permanece para a etapa 6.

## Limites desta etapa

- O expediente e o status editados são persistidos, mas o portal antigo do cliente ainda usa a unidade fixa e o expediente fixo. Aplicação no fluxo de agendamento será feita nas etapas 4 e 5.
- O isolamento novo abrange Minha Barbearia e equipe. Os CRUDs legados de clientes/agendamentos, o catálogo global de serviços e os relatórios ainda precisam da revisão de autorização e consultas prevista nas próximas etapas. Esta entrega não certifica isolamento completo do sistema.
- Expediente tem um intervalo por dia e não atravessa meia-noite. Observações não criam bloqueios automáticos. Intervalos, folgas individuais e horários especiais são evolução posterior.
- Coordenadas são opcionais e informadas manualmente. Não existe geocodificação nem cálculo de proximidade nesta etapa.
- A autenticação mantém a arquitetura existente de contas configuradas. Não foi implementado cadastro geral de contas ou autenticação multiempresa completa.
- Testes de controllers usam substitutos controlados das operações Mongoose. Não substituem teste integrado com MongoDB real nem comprovam concorrência do servidor de banco.

## Como testar manualmente

1. Com MongoDB e ambiente local configurados, iniciar `npm run dev` em `backend` e `npm start` em `frontend`.
2. Entrar com o gestor já configurado e abrir **Minha Barbearia**. A unidade precisa estar vinculada ao e-mail da sessão.
3. Alterar telefone, endereço ou expediente, salvar e recarregar. Conferir a persistência.
4. Deixar ambas as coordenadas vazias e salvar; depois informar apenas uma e verificar a mensagem de erro.
5. Tentar fechamento anterior à abertura, nenhum dia da semana ou coordenadas fora dos limites.
6. Com a sessão autenticada, tentar `PUT /api/barbearias/:id` para outra unidade: esperar 404. Tentar enviar `adminEmail` para a unidade própria: esperar 400.
7. Abrir Equipe e conferir que somente profissionais das unidades autorizadas aparecem. Testar via API a tentativa de transferência para unidade alheia.
8. Abrir a tela em 390 px, 768 px e desktop; verificar campos, seleção de dias e botão Salvar sem rolagem horizontal.

## Verificações automatizadas

- `cd backend` → `npm test`: schemas, permissões, identidade profissional, validações, contagem e controllers, além da suíte existente.
- `cd frontend` → `npm test -- --watch=false`: suíte existente e testes de formulário, estado vazio e erro da API.
- `cd frontend` → `npm run build`: compila TypeScript, templates e estilos Angular.

Nenhuma dependência foi adicionada.
