# BarberclubDesenvolvimento

CRUD de serviços para uma barbearia, com frontend Angular e API REST em Node.js/Express conectada ao MongoDB.

## Como executar

1. Tenha uma instância do MongoDB disponível.
2. Em `backend`, ajuste o `.env`, execute `npm install` e `npm run dev`.
3. Em `frontend`, execute `npm install` e `npm start`.
4. Acesse `http://localhost:4200`.

A API usa `http://localhost:3000` por padrão. Nunca versione credenciais reais no `.env`.

## Evolução acadêmica

A [documentação da etapa 2](docs/etapa-2.md) explica o cadastro de barbearias, a autorização da equipe por unidade, a compatibilidade dos vínculos antigos, os endpoints e o roteiro de testes manuais. A integração dessas regras com o agendamento e os relatórios será feita nas etapas seguintes.

A [documentação da etapa 3](docs/etapa-3.md) descreve o endereço opcional do cliente, o catálogo real, a pesquisa, a priorização por localização e as verificações automatizadas e com MongoDB real.

A [documentação da etapa 4](docs/etapa-4.md) explica o agendamento multiunidade, a pré-seleção pelos cards, a validação de profissionais, a compatibilidade dos agendamentos antigos e a correção acessível da seleção de horários, com testes e limites para a etapa 5.

A [documentação da etapa 5](docs/etapa-5.md) detalha expediente/timezone, conflitos do cliente e profissional, concorrência e recuperação explícita da trava, remarcação segura, histórico paginado, compatibilidade e testes.
