# Etapa 11 — Polimento visual e padronização

Data da implementação: 15/11/2026.

**Estado: polimento visual implementado e frontend aprovado; integração backend com regressões, validação visual em navegador e push pendentes.** Não considerar a etapa encerrada até preencher a matriz visual abaixo. Não foi iniciada a Etapa 12 nem implementado o cadastro reservado ao outro desenvolvedor.

## Estado inicial

HEAD inicial e origin/main: e9bb233 (Etapa 10). A única alteração preexistente era analytics em frontend/angular.json, preservada fora dos commits. Baseline reexecutado: 274 testes backend, 144 frontend. Nenhuma alteração backend, dependência, seed, migration ou escrita em MongoDB real foi necessária.

## Auditoria por página (templates e estilos)

| Página real | Inconsistência | Prioridade e correção |
| --- | --- | --- |
| Login | Botão com dourado claro e estilos de contas demonstrativas já removidas do HTML | Alta: cor principal com mais contraste; limpeza de CSS sem uso |
| ClientePortalPage — Início/unidades | Espaçamentos, raios e cores próprios | Média: tokens de marca, cards e ações comuns |
| ClientePortalPage — Agendar | Áreas de toque e tamanhos dos controles | Alta: mínimo de toque, sem alterar a proteção contra sobreposição dos radios |
| ClientePortalPage — Agenda/Perfil/Histórico | Botões de ações pequenos e diferenças entre cards | Média: áreas de toque e quebras de ações; histórico do cliente existente preservado |
| BarbeiroPortalPage — Minha Agenda | Dourado claro, títulos e cards fora da escala | Alta: cor principal, título e raios compartilhados |
| Serviços | CSS usado como dependência por outras páginas; botões, toggle e ações com estilos próprios | Média: stylesheet administrativo movido para shared/admin-page.scss; toggle com foco visível |
| Clientes (cadastro administrativo existente) | Histórico em painel modal sem diálogo nativo; status bruto | Alta: reutilização da diretiva de diálogo da Etapa 10 e rótulos de apresentação |
| Barbeiros | Labels não associados, fechamento sem nome acessível, mensagens sem role | Alta: for/id, aria-required, nome do botão e status/alert |
| Agendamentos administrativos | Mesmos problemas de labels/fechamento; cabeçalho de ações vazio | Alta: associação dos campos, nomes e semântica; nenhuma mudança nos validadores |
| Minha Barbearia | Folha administrativa acoplada à página Serviços | Média: referência ao arquivo compartilhado e tokens |
| Fidelidade (cliente/equipe) | Tema verde, títulos sem serifa, raios diferentes | Média: marca comum nos controles; verde mantido no saldo/progresso/sucesso |
| Planos e assinaturas (cliente/gestor/detalhes) | Tema azul escuro isolado do resto do sistema; status e métodos brutos | Média: superfícies claras da marca e rótulos em português |
| Dashboard | Tipografia e cards independentes; coluna de total estreita | Média: tokens e coluna numérica que acomoda o conteúdo |
| Relatórios | Títulos maiores e linhas sem quebra para nomes longos | Média: escala comum e quebra de linhas |
| Rotas/diálogo global | Aba continuava com título genérico de Serviços; ações do diálogo podiam ficar comprimidas | Média: títulos por rota e ações flexíveis |

Esta auditoria foi feita no código atual. Capturas da Etapa 10 não são evidências do resultado da Etapa 11.

## Sistema visual

- styles/_tokens.scss: creme, branco, carvão e dourado; cores semânticas de sucesso/erro/aviso; escala de espaços 4/8/12/16/24/32; raio 6 px nos controles e 8 px nos cards; altura de controle 46 px; sombra leve; títulos Georgia e corpo Inter.
- styles/_components.scss: defaults de controles, foco visível, quebra de texto, cursor desabilitado, suporte a movimento reduzido. Radios/checkboxes são excluídos das regras de tamanho dos campos de texto.
- shared/_form-controls.scss: mixin compartilhado entre fidelidade e assinaturas, incluindo componentes filhos. Mantém estilos locais de layout; não adiciona biblioteca.
- shared/admin-page.scss: folha existente de Serviços, Clientes, Barbeiros, Agendamentos e Minha Barbearia centralizada em local apropriado. O arquivo anterior de Serviços foi movido, não duplicado no estado final.
- A paleta verde continua indicando saldo/sucesso e vermelho continua indicando erro/cancelamento. Identidade escura do login e da navegação preservada.

## Formulários, textos e acessibilidade

Labels de Barbeiros e Agendamentos usam for/id. Obrigatoriedade é anunciada via aria-required, sem inserir Validators nem alterar submissão. Botões de fechar têm nome acessível. Mensagens de sucesso/erro usam status/alert. Cabeçalhos de ações não ficam semanticamente vazios.

Textos passam a usar “Novo serviço”, “Novo cliente”, “Novo barbeiro”, “Novo agendamento”, “Salvar versão do plano”, “Editar plano” e “Forma de pagamento presencial”. Ações de exclusão física continuam chamadas Excluir; cancelamento de reserva/assinatura mantém seu significado específico.

RotuloApresentacaoPipe traduz somente a apresentação de status e meios de pagamento. Valores persistidos e payloads permanecem iguais; valores desconhecidos são exibidos como recebidos, sem inventar um status. LOCALE_ID pt-BR usa o locale já registrado em main.ts para moeda/números brasileiros. Não modifica timezone ou datas persistidas.

O histórico administrativo de Clientes passou a usar DialogoAcessivelDirective já existente, com diálogo nativo, Escape, foco inicial no fechamento e restauração do foco. O diálogo global mantém a mesma diretiva e callbacks, com ações que podem quebrar linha. O formulário de cadastro existente recebeu apenas apresentação; nenhum módulo de cadastro novo foi criado.

## Responsividade: o que foi implementado e o que falta

Implementados min-width:0 nos campos, quebra de ações/filtros, botões com área mínima, cards flexíveis, quebra de nomes/descrições e layout móvel do histórico. Preservadas as regras responsivas existentes das tabelas e do calendário/agenda. Não foi usado overflow:hidden global para mascarar problemas.

A ferramenta de inspeção visual falhou antes de abrir o navegador com erro de inicialização do runtime (“registered runtime ownership is missing”; após reset, “trusted Node process exited unexpectedly”). Comandos de leitura/teste funcionaram mediante execução aprovada fora do sandbox. A ferramenta de interface não possui essa alternativa disponível nesta sessão. Nenhuma evidência visual nova foi produzida.

| Verificação no navegador | 390 px | 768 px | 1280 px |
| --- | --- | --- | --- |
| Login, Home e escolha de unidade | Pendente | Pendente | Pendente |
| Agendar, radios adjacentes e Agenda do cliente | Pendente | Pendente | Pendente |
| Minha Agenda e Perfil | Pendente | Pendente | Pendente |
| Serviços, Clientes, Barbeiros e Agenda administrativa | Pendente | Pendente | Pendente |
| Minha Barbearia, Dashboard e Relatórios | Pendente | Pendente | Pendente |
| Fidelidade e Planos/assinaturas (cliente/gestor/detalhes) | Pendente | Pendente | Pendente |
| Diálogos, Tab/Escape, loading, erros e textos longos | Pendente | Pendente | Pendente |

Ao retomar: usar o runner isolado da Etapa 10, conferir visualmente cada largura, medir scrollWidth/clientWidth, verificar teclado/foco/contraste, nomes longos, formulários abertos, tabelas e gráficos; registrar capturas fora do Git. Corrigir regressões encontradas antes do push. Não declarar conformidade WCAG integral.

## Testes executados

| Verificação | Resultado |
| --- | --- |
| Backend npm test antes de integrar origin/main | 274 aprovados; MongoDB temporário isolado |
| Backend npm test após integrar dd3a2ca | 255 contabilizados: 244 aprovados e 11 falhas; suíte de segurança não carregou |
| Frontend npm test | 147 aprovados, 15 arquivos; 144 anteriores preservados |
| TypeScript aplicação | Aprovado |
| TypeScript testes | Aprovado |
| Build Angular | Aprovado; bundle inicial 376,43 kB, transferência estimada 98,45 kB |
| git diff --check | Sem erros de whitespace |
| Inspeção visual real 390/768/1280 | Pendente por falha da ferramenta |

O bundle inicial anterior era 374,35 kB; diferença de 2,08 kB pelos padrões globais e localização, mantendo o orçamento configurado. Não foram instaladas dependências nem alterado angular.json.

shared/apresentacao.spec.ts acrescenta três testes: labels/fechamento do formulário de barbeiro, labels e validade original do formulário de agendamento, tradução de status com fallback para valor desconhecido. A suíte existente continua cobrindo radios, confirmação, remarcação, permissões, fidelidade e planos. Testes DOM não comprovam ausência de overflow nem substituem inspeção visual.

Comandos (cada um executado separadamente): backend npm test; frontend npm test; frontend node_modules/.bin/tsc.cmd --noEmit -p tsconfig.app.json; o mesmo para tsconfig.spec.json; frontend npm run build. A demonstração segue os comandos e cuidados de docs/etapa-10.md.

## Git e próximos passos de fechamento

Commits locais separados por padrões visuais, semântica/textos e documentação. Analytics permanece fora deles. Antes de qualquer push, executar git fetch origin, revisar novos commits de origin/main e integrar mudanças de outro desenvolvedor sem sobrescrevê-las. O push desta etapa aguarda a correção da integração backend e a matriz visual; não foi autorizado tratar testes DOM como validação visual completa.

## Explicação didática

Os tokens são variáveis CSS reaproveitadas pelas páginas; mudar uma cor ou dimensão central evita divergências. Angular mantém os mesmos formulários, serviços e chamadas à API. O backend e MongoDB não foram modificados. Labels, estilos, títulos e rótulos de status afetam a apresentação, preservando a fonte de verdade e as regras de negócio existentes.

## Integração recebida durante o fechamento

O fetch de 15/11/2026 encontrou dd3a2ca, publicado pelo outro desenvolvedor: cadastro de clientes com senha e login pelo banco. Foi integrado sem conflito por merge 243eda2, preservando ambos os trabalhos e sem reescrever histórico. Os três arquivos backend recebidos permaneceram exatamente como em origin/main.

A suíte, aprovada antes da integração, passou a falhar. A revisão identificou:

- Remoção da exportação validarConfiguracaoAutenticacao, ainda importada por server.js e pelos testes de segurança; impede a inicialização normal da API.
- Remoção de Cliente.cadastradoPor, utilizado pela autorização administrativa da Etapa 10.
- Retorno de credenciais/segredo padrão e remoção da configuração por hash, limitação de tentativas e validação reforçada de sessão.
- Falhas no login demonstrativo por hash, nos cabeçalhos de proteção e no fluxo integrado.

Não foram alterados/removidos testes para acomodar a regressão. Corrigir essa integração exige autorização para atuar no backend, pois a Etapa 11 foi explicitamente restrita ao visual. A autorização foi solicitada; o cadastro do outro desenvolvedor não foi reimplementado nem descartado. Não realizar push enquanto essas falhas persistirem.

Commits locais de implementação: 271bb2e (padrões visuais), 56c6bfd (templates, textos e testes). Merge de integração: 243eda2. Analytics permanece fora dos commits.


## Atualização da integração para a pré-banca (17/11/2026)

Os bloqueios de backend descritos acima foram corrigidos após autorização expressa. O cadastro remoto mais recente foi preservado e integrado com as proteções da Etapa 10. Resultado: 282 testes backend, 147 frontend, TypeScript e build aprovados. Evidências, comandos da demonstração e limites da verificação visual estão em [pre-banca-2026-11-17.md](pre-banca-2026-11-17.md). O diagnóstico anterior permanece como registro do estado antes da correção.
