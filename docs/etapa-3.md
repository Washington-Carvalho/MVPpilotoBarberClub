# Etapa 3 — Cliente e busca de barbearias

## Entrega

Endereço opcional no perfil, catálogo real de unidades ativas, busca por nome/cidade/bairro, priorização por localização, copiar endereço e ajustes de navegação do cliente. Não foram implementadas funcionalidades das etapas 4–12.

O schema Cliente recebeu o subdocumento `endereco`, sem identificador próprio, com CEP, logradouro, número, complemento, bairro, cidade, UF, latitude e longitude. Campos textuais são opcionais; coordenadas podem ser nulas. Clientes antigos continuam funcionando sem migração. O endereço usa `select: false`, ficando oculto nas consultas comuns. Somente o controller do perfil próprio o seleciona explicitamente.

## Comunicação e endpoints

- `GET /api/portal/catalogo`: agora entrega `{ barbearias }` a clientes autenticados. Consulta somente unidades ativas, seleciona campos públicos explicitamente e calcula profissionais ativos por uma agregação em lote. Não devolve `adminEmail`, `recepcaoEmails` ou observações administrativas.
- `GET /api/portal/cliente?visao=inicio|perfil|agenda|agendar`: identifica o cliente pelo e-mail da sessão. Início busca somente o próximo agendamento ativo; Perfil não consulta agenda; Agendar consulta os cadastros já utilizados pelo formulário. Agenda preserva a consulta histórica existente. A ausência do parâmetro usa a visão Agenda.
- `PUT /api/portal/cliente/perfil`: aceita somente nome, telefone e endereço. A identidade vem da sessão; ID/e-mail arbitrários e campos desconhecidos são rejeitados. O endereço enviado substitui o subdocumento inteiro; campos omitidos nele ficam vazios. Omitir `endereco` preserva o endereço existente.

O Angular chama esses endpoints por `PortalService`, usando o interceptor de autenticação existente. O middleware mantém a restrição ao perfil cliente. O controller valida a entrada e o Mongoose aplica as validações do schema antes da gravação no MongoDB. Nome/telefone não podem ficar vazios; CEP e UF têm formatos validados; textos têm limites; coordenadas devem ser finitas, estar nos limites geográficos e ser informadas em par.

## Busca e proximidade

Busca e ordenação ocorrem no Angular, em `utils/localizacao.ts`, sobre o catálogo pequeno já recebido. Não há requisição por tecla nem por card. A normalização remove acentos, ignora caixa e compacta espaços. Todos os termos digitados precisam aparecer no conjunto nome/cidade/bairro.

Sem pesquisa, unidades com coordenadas válidas e cliente também com coordenadas são ordenadas por Haversine. A distância é em linha reta, não percurso de carro. Coordenadas zero são válidas; valores ausentes não são convertidos para zero.

Em catálogos mistos, as unidades com distância calculável vêm primeiro. As demais usam: mesmo bairro e cidade, mesma cidade, demais. Quando ambos os estados estão preenchidos, estados diferentes impedem a correspondência textual de cidade. O desempate é por nome e ID. Com pesquisa preenchida, filtra-se por texto e ordena-se por nome/ID.

Sem cidade nem coordenadas do cliente, usa-se ordenação estável por nome/ID. O convite para cadastrar endereço não bloqueia o portal. Não há API externa, mapa ou geocodificação: endereços textuais não fornecem coordenadas confiáveis por si só. Distâncias numéricas só aparecem quando calculadas com coordenadas válidas.

## Interface e preparação para a próxima etapa

- Cards exibem nome, descrição, endereço, expediente resumido, quantidade de profissionais ativos e, quando possível, informação de localização.
- Clipboard API copia o endereço; falhas orientam a cópia manual. A montagem evita repetir um número já presente ao final do endereço legado.
- Perfil não tem o botão Agendar agora. Agenda tem Novo agendamento e abre `/cliente?aba=agendar`.
- As abas usam query parameter, com suporte à navegação do navegador. Os cards preservam o ID real para uma futura seleção de unidade, mas não oferecem um atalho incompleto de agendamento.
- O booleano legado de favorito foi preservado como preferência geral por Barber Club; não representa favoritos por unidade.
- Loading, erros com repetição, pesquisa sem resultados e limpeza da busca estão implementados.

O formulário e as regras antigas de criação de agendamento não foram convertidos para múltiplas unidades. Também não foi corrigida nesta etapa a remarcação legada, nem foram implementados pagamentos, calendário profissional, relatórios ou gestor atendendo como barbeiro.

## Arquivos

Criados no backend: `models/Endereco.js`, `services/perfilCliente.js`, `controllers/clientePortalController.js`, `controllers/catalogoController.js`, os testes desses controllers e `scripts/verificar-etapa3.js`.

Criados no frontend: `models/endereco.model.ts`, `models/catalogo.model.ts`, `utils/localizacao.ts`, seu teste e `pages/cliente-portal/cliente-portal.page.spec.ts`.

Alterados: `backend/src/models/Cliente.js`, `backend/src/controllers/portalController.js`, `backend/src/routes/portalRoutes.js`, `frontend/src/app/services/portal.service.ts` e os três arquivos da página cliente (TypeScript, HTML, SCSS). A documentação foi vinculada no README. As alterações anteriores da etapa 2 foram preservadas.

## Verificações realizadas

- Backend: 56 testes passaram, incluindo catálogo público, perfil próprio, tentativa de trocar identidade, coordenadas e compatibilidade com documentos antigos.
- Frontend: 22 testes passaram, incluindo busca, fallback, Haversine, clipboard, perfil, erros e navegação.
- TypeScript: verificações `--noEmit` para aplicação e testes passaram.
- Build Angular: aprovado. Pacote inicial passou de 526,42 kB na etapa 2 para 543,82 kB (+17,40 kB; cerca de 3,3%). Permanece o aviso acima de 500 kB; orçamento não foi alterado.
- MongoDB real: verificação somente de leitura aprovada, com 3 unidades ativas, catálogo sem campos administrativos, perfil próprio e resumo da Home corretos. Endereço permaneceu oculto na consulta comum. Nenhuma gravação, seed, migração, exclusão ou criação de índices foi executada por essa verificação.
- Responsividade: inspeção no navegador em 390, 768 e 1280 px, em prévia isolada com dados de teste. Cards e pesquisa sem overflow horizontal nas larguras verificadas; Perfil mobile sem o botão removido; Agenda abriu a aba Agendar. Cópia de endereço mostrou feedback de sucesso. A prévia não faz parte do produto e foi encerrada após os testes.
- Nenhuma dependência adicionada. Não foram incluídos arquivos `.env` reais.

O teste com banco real não gravou um endereço, para preservar os documentos existentes. O caminho de edição foi coberto por testes de validação/controller e componente com substitutos controlados. Uma gravação manual autorizada no cadastro próprio ainda é recomendada antes de apresentar o sistema.

## Executar e testar manualmente

1. Com dependências e MongoDB configurados, executar `npm run dev` em `backend` e `npm start` em `frontend`.
2. Entrar como cliente e conferir as unidades reais na Home. Unidade inativa não deve aparecer.
3. Pesquisar nome, bairro e `Sao Paulo`; testar caixa/espaços, uma busca inexistente e Limpar pesquisa.
4. No Perfil, salvar cidade/bairro e voltar à Home. Conferir a prioridade textual. Testar também endereço vazio.
5. Se conhecer coordenadas reais, preencher ambas e conferir a ordem e o rótulo em linha reta. Sem coordenadas, não deve aparecer distância numérica.
6. Copiar um endereço e colar em um editor. Em navegador que negue clipboard, conferir a orientação de cópia manual.
7. Verificar Perfil sem Agendar agora e Agenda com Novo agendamento. Abrir também `/cliente?aba=agendar` diretamente.
8. Para repetir somente a leitura integrada, executar `node scripts/verificar-etapa3.js` em `backend`. O script não imprime credenciais, endereço pessoal nem conteúdo de conexão.

As consultas administrativas legadas e o isolamento completo de agendamentos continuam sujeitos às etapas seguintes. A agenda histórica ainda não tem paginação; esta etapa apenas evita carregá-la na Home e no Perfil.
