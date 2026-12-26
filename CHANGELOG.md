# Registro de mudanças

Mudanças relevantes do sistema. O formato segue o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/),
e as versões seguirão o [Versionamento Semântico](https://semver.org/lang/pt-BR/) a partir do primeiro
lançamento. Todo PR com mudança visível atualiza a seção "Não lançado".

## [Não lançado]

### Adicionado

- **Ordenar as listas pelo cabeçalho da tabela** (consultoras, potenciais, base da reativação, clientes, tarefas,
  vendas e produtos; [referência](docs/api/referencia.md#listas-paginação-e-ordenação)): o clique no título da coluna
  ordena a base inteira no servidor, não só a página aberta, nos dois sentidos e com os vazios no fim. A ordem fica na
  URL (`ordenarPor` e `sentido`) e se mantém na paginação e nos filtros. As colunas de cada lista são uma lista fechada
  no contrato: outra dá 400, e nenhum texto da URL chega ao SQL. Etapa e prioridade seguem a ordem do funil e de
  urgência, não a do alfabeto. Primeiro ponto da fase 1 pedida pelo diretor em 19/12/2026.

- **Passo a passo, a API** (PR 1, [ADR 0035](docs/adr/0035-passo-a-passo-com-etapas-que-viram-tarefas.md),
  [serviço de execução](docs/servicos/execucao.md#passo-a-passo)): a tela 06 segue o relatório de 19/12/2026
  ("roteiros guiados"). A diretora cadastra roteiros (etapas com quem faz e prazo "hoje" ou "dia N") e aplica um a
  uma consultora, a um potencial ou à unidade; cada etapa vira uma tarefa, com a responsável que a etapa diz: a
  diretora, a consultora (mesmo sem login, e a diretora marca por ela) ou as duas (a consultora responde, a diretora
  acompanha). Uma aplicação ativa por roteiro e por pessoa; concluir a última etapa conclui o passo a passo, e
  cancelar pede um motivo e cancela só as etapas em aberto. O progresso (concluídas ÷ total, com as vencidas) sai das
  tarefas. A tarefa ganhou a consultora como responsável e a acompanhante. A exportação e a eliminação de titulares
  da execução incluem as tarefas de que a consultora é a responsável e o passo a passo aplicado a ela. Permissão
  `roteiro` só para a diretora e a administradora. As telas e os roteiros de exemplo da demonstração vêm no PR 2.

- **A demonstração volta ao Droplet da DigitalOcean**
  ([ADR 0033](docs/adr/0033-ambiente-de-demonstracao.md#volta-do-droplet-atualização-de-21122026),
  [guia](docs/guias/demonstracao.md)): o `infra/demo/subir.sh` prepara um Ubuntu 24.04 (SSH só por chave, UFW só com
  SSH, atualizações automáticas, swap, Docker com a chave conferida), clona o repositório por HTTPS, sem deploy key, e
  chama o mesmo `subir-local.sh` da opção local; sem Node no servidor, os segredos são gerados no `node:26-alpine` das
  imagens. A manutenção dos dados pessoais roda a cada 15 minutos (cron), incluindo a da identidade. O
  `infra/demo/remover.sh` chama o `remover-local.sh` e apaga imagens, agendamento e código. O computador fica para
  testar a subida; cada máquina usa um túnel próprio. A LGPD volta a registrar os e-mails das contas no Droplet, fora
  do Brasil.

- **Job "Pilha completa sobe" na CI** ([qualidade](docs/guias/qualidade.md)): sobe o perfil `completo` do
  `docker-compose.yml` (proxy, web, gateway, serviços, migrações, banco e mensageria) com `--wait` e pede
  `/api/saude/pronto` pelo proxy. Os jobs de imagem só constroem; uma imagem que constrói e não sobe (dependência que
  ficou fora da imagem, migração que falha, variável nova que a configuração recusa) só aparecia ao subir a
  demonstração. Na falha, o job imprime o estado e os logs dos containers. Entrou nos checks obrigatórios da regra
  "Proteção da main" em 19/12/2026, que passam a ser 10.

- **Teste de ponta a ponta da eliminação de titulares** (PR 5c-1,
  [ADR 0032](docs/adr/0032-pedidos-de-titulares.md#eliminação-na-manutenção-atualização-de-18122026)): cria os
  cadastros de uma consultora nos quatro serviços, registra o pedido de eliminação, roda a manutenção até o pedido
  ficar "pronto" e procura nome, código MK, telefone e e-mail em todas as tabelas de todos os bancos. A equipe, a
  execução e o desenvolvimento exportam `./banco/esquema` e `./manutencao/reter` para o teste.

- **Restauração de backup dos pedidos de titulares** ([ADR 0032](docs/adr/0032-pedidos-de-titulares.md#backups)):
  `npm run manutencao:restaurar -w @central/identidade -- --desde <data do backup>` lê a lista de pedidos atendidos
  do registro imutável e, para cada pedido "aceito" desde o backup, recria o pedido que sumiu, apaga a conta que
  voltou e publica de novo `titular.eliminacao_pedida`. O guia de deploy ganhou o passo a passo.

- **Limpeza do "já processado" dos consumidores de eventos**
  ([ADR 0015](docs/adr/0015-mensageria-rabbitmq-outbox.md#limpeza-do-já-processado-atualização-de-18122026)): a
  identidade, a equipe, a execução e o desenvolvimento apagam de `nest_outbox.inbox` as linhas com mais de 90 dias, a cada 6
  horas (`LimpezaDaCaixaDeEntrada`, no `@central/nucleo`). Antes, a tabela crescia sem limite.

- **Andamento dos pedidos de titulares na identidade** (PR 5b-3,
  [ADR 0032](docs/adr/0032-pedidos-de-titulares.md#andamento-e-conclusão-atualização-de-18122026)):
  - a identidade consome `titular.eliminacao_concluida` da fila nova `identidade.eventos` (com a fila de mortos de
    30 dias) e anota o andamento de cada serviço na tabela `andamento_do_pedido` (migração 0005 da identidade; a
    aplicação só lê e insere). A parte da identidade conclui junto com o pedido;
  - com os quatro serviços, o pedido fica "pronto" (a resposta passa a valer) e a entrada "concluído" vai para a
    lista de pedidos atendidos, uma vez só (`<protocolo>-concluido`);
  - núcleo: o tratador de eventos aceita uma lista de publicadores, sempre com o usuário do RabbitMQ igual à origem;
    o registro imutável fora do ar devolve a mensagem à fila em vez de mandá-la para a fila de mortos.

  Quem já tem o ambiente local: `docker compose restart mensageria` (carrega a fila e a permissão novas) e
  `npm run banco:migrar`.

- **Retenção do registro de acesso na identidade** ([ADR 0032](docs/adr/0032-pedidos-de-titulares.md)): o papel
  `identidade_manutencao` e o comando `reter.js` (`npm run manutencao:reter -w @central/identidade`) apagam o
  registro de acesso 6 meses depois do fim de cada sessão (Marco Civil, art. 15). O SQL de init, o compose (perfil
  `manutencao`), a demonstração e o `gerar-segredos` ganharam o papel; ambiente local já criado precisa de
  `npm run infra:atualizar-bancos` antes de `npm run banco:migrar`.

- **Eliminação a pedido da titular na manutenção da execução e do desenvolvimento** (PR 5b-2,
  [ADR 0032](docs/adr/0032-pedidos-de-titulares.md#eliminação-na-manutenção-atualização-de-18122026)):
  - execução: tarefas e compromissos da consultora com título fixo e sem descrição, local e resultado; ficha da
    cliente anonimizada e os consentimentos dela apagados, com as vendas mantidas; o nome da conta removida vira
    "Conta removida" nas tabelas e dentro da cópia do histórico (o gatilho do histórico aceita só essa troca). O texto
    aceito em consentimentos de outras clientes não muda;
  - desenvolvimento: observações dos registros de curso, objetivo e observações do plano e de cada etapa vazios;
  - migrações `0013` (execução) e `0011` (desenvolvimento) com o gatilho `registro_auditoria_so_limpeza` e os GRANTs
    por coluna; usuários S3 `execucao-manutencao` e `desenvolvimento-manutencao` no Compose, na demonstração e nos
    testes do registro imutável.

- **Exportação da conta de acesso e resposta dos pedidos de titulares** ([ADR 0032](docs/adr/0032-pedidos-de-titulares.md)):
  - `GET /api/titulares/identidade/dados`: a conta de acesso (nome, e-mail, papel na unidade) e o registro de acesso
    das sessões (IP, navegador e horários), sem senha nem token. A página de exportação junta agora os quatro serviços
    e acha a conta pelo cadastro da consultora; o aviso de que esses dados faltavam saiu;
  - `POST /api/titulares/identidade/pedidos/:id/resposta`: grava o dia em que a diretora enviou a resposta, só no
    pedido pronto.

- **Registro dos pedidos de titulares** ([ADR 0032](docs/adr/0032-pedidos-de-titulares.md)):
  `POST /api/titulares/identidade/pedidos`, só para a diretora, com a identidade de quem pediu confirmada. O servidor
  gera o protocolo e o prazo de 15 dias. O pedido de eliminação ou de oposição faz tudo numa transação:
  - apaga os convites da unidade para a conta da pessoa e, se a conta é só desta unidade, copia o registro de acesso
    das sessões (Marco Civil, art. 15) e apaga a conta: o login e as sessões caem na hora. Se a conta também é de outra
    unidade, só sai desta;
  - publica `titular.eliminacao_pedida` com o protocolo, que equipe, execução e desenvolvimento já consomem;
  - grava a entrada "aceito" na lista de pedidos atendidos do registro imutável. Sem o registro imutável, nada
    acontece (503).

- **Eliminação a pedido da titular na manutenção da equipe** (PR 5b-1,
  [ADR 0032](docs/adr/0032-pedidos-de-titulares.md#eliminação-na-manutenção-atualização-de-18122026)):
  - tarefa comum no núcleo (`tarefaDeEliminacaoDeTitular`): aplica as regras do serviço, limpa o histórico, troca o
    autor da conta removida por "Conta removida", apaga as dead letters que citam os IDs, grava o registro de
    exclusões e grava `titular.eliminacao_concluida` na caixa de saída;
  - regras da equipe: consultora e reativação anonimizadas; potencial apagado com os contatos, ou anonimizado se
    virou consultora;
  - histórico: a manutenção só altera `usuario_nome`, `dados_anteriores` e `dados_novos`, e o gatilho
    `registro_auditoria_so_limpeza` só aceita "Conta removida" e NULL. A verificação de partida confere o gatilho;
  - registro de exclusões gravado uma vez só, na chave do protocolo e do serviço (`gravarUmaVez`): a nova tentativa
    depois de uma falha é reconhecida como repetição;
  - usuário S3 da manutenção (`<serviço>-manutencao`), que só grava em `exclusoes/`, no `preparar.sh`, no compose
    e na demonstração (senha gerada pelo `gerar-segredos`; um `.env.demo` antigo a ganha na próxima subida).

- **Base dos pedidos de titulares na identidade** ([ADR 0032](docs/adr/0032-pedidos-de-titulares.md)):
  - `GET /api/titulares/identidade/pedidos`, a primeira rota protegida da identidade: o gateway troca a sessão pelo
    token de contexto, e a identidade o confere com a própria chave pública. Só a diretora; só a unidade do contexto;
  - tabelas `pedido_de_titular` (só IDs e datas; sem DELETE, e só a situação e a resposta mudam) e
    `registro_de_acesso` (a aplicação só insere), com RLS e `FORCE`;
  - caixa de saída (`nest_outbox`) e o usuário `identidade` no RabbitMQ, que só publica em `central.eventos`. Também
    na demonstração, com senha gerada pelo `gerar-segredos`; um `.env.demo` antigo ganha essa senha na próxima subida,
    sem mudar as outras.

  Quem já tem o ambiente local: `npm run configurar` (acrescenta o `MENSAGERIA_URL` ao `.env` da identidade),
  `docker compose restart mensageria` (carrega o usuário novo) e `npm run banco:migrar`.

- **Registro imutável** ([ADR 0032](docs/adr/0032-pedidos-de-titulares.md)): a porta `RegistroImutavel`
  (`@central/nucleo/registro-imutavel`) e o adaptador S3, para a lista de pedidos atendidos e o registro de exclusões
  ficarem fora dos bancos e sobreviverem à restauração de um backup. Cada registro é um objeto novo, gravado com Object
  Lock em modo compliance (nem a conta raiz apaga antes do fim da retenção) e sem sobrescrever. A assinatura das
  requisições (SigV4) usa `node:crypto`, sem o SDK da AWS, e confere com os vetores de teste da AWS e com um servidor S3
  de verdade.
  - **No ambiente:** o MinIO entra no `docker-compose.yml` (`npm run infra:subir`), e o `infra/registro/preparar.sh`
    cria o bucket com bloqueio, retenção padrão em compliance de 30 dias e um usuário da identidade que grava, lê e
    lista, mas não apaga. Os testes da identidade e os de ponta a ponta sobem o mesmo MinIO com o mesmo script;
  - **Partida da identidade:** confere o bloqueio e o versionamento do bucket e não sobe sem eles
    ([deploy](docs/guias/deploy.md#registro-imutável)).

  Quem já tem o ambiente local: `npm run configurar` (acrescenta as `REGISTRO_*` ao `.env` da identidade) e
  `npm run infra:subir`.

- **Arquitetura de microsserviços** ([ADR 0005](docs/adr/0005-microsservicos.md)): gateway, identidade e
  equipe em NestJS 12 (Fastify), cada um com banco próprio no PostgreSQL 18, e eventos pelo RabbitMQ 4 com
  caixa de saída transacional.
- **Gateway**: única porta pública da API. Tem tabela de rotas explícita, lista de cabeçalhos permitidos
  por rota, limite de tamanho, CSRF por origem e troca da sessão por um token de contexto.
- **Identidade**:
  - login com e-mail e senha (Better Auth, Argon2id, recusa de senha vazada);
  - unidades, papéis (diretora, administrador, consultora) e convites;
  - criação de unidade pela linha de comando;
  - emissão do token de contexto (EdDSA, 60 s) e publicação das chaves (JWKS).
- **Equipe**: cadastro de consultoras com código MK único por unidade, iniciadora e status oficial
  ("A confirmar" quando vazio). Inclui busca, arquivamento, histórico de alterações e os eventos
  `consultora.*`.
- **Potenciais** (tela 03): funil com as etapas do PDF, contatos (somente acréscimo), retornos atrasados e
  resumo (contatos do dia, inícios do mês). A confirmação de início cria ou vincula a consultora numa
  transação só e publica `potencial.convertido`. O painel passou a mostrar os indicadores do funil.
- **Tarefas** (tela 07), no novo serviço de **execução** (banco `central_execucao`, porta 3336):
  - título, descrição, prioridade, responsável, prazo e vínculo com consultora ou potencial;
  - estados do PDF, vencidas no topo da lista e filtro "Só as minhas";
  - conclusão com resultado e data; concluída ou cancelada fica somente leitura até ser reaberta, e nada é
    apagado;
  - indicadores no painel (vencidas, que vencem hoje, concluídas no mês) e as tarefas abertas no perfil da
    consultora e do potencial;
  - se a equipe ou a execução cair, essas telas abrem com um aviso no lugar dos dados do serviço fora do ar.
    Responsável e vínculo ficam guardados só pelo ID, com o nome montado na tela
    ([ADR 0021](docs/adr/0021-referencias-entre-servicos-por-id.md)). Falta importar as 51 tarefas da Central
    atual.
- **Agenda** (tela 08), no serviço de execução:
  - compromissos com os tipos do PDF (entrevista de início, apresentação, treinamento, retorno, reunião),
    responsável e vínculo com consultora ou potencial;
  - visões de dia, semana e mês, com filtros por tipo, "Só os meus" e situação;
  - dia e hora ficam como no relógio da unidade, sem fuso no valor: uma mudança futura no horário de verão não
    mexe em nenhum compromisso ([ADR 0024](docs/adr/0024-dia-e-hora-no-relogio-da-unidade.md));
  - cancelado fica somente leitura até ser reativado, e nada é apagado;
  - o perfil da consultora e o do potencial mostram os próximos compromissos dela, com o link para todos
    (critério de aceite do PDF). Lembretes e integração com calendário externo ficam para depois.
- **Reativação** (tela 04), no serviço de equipe
  ([ADR 0025](docs/adr/0025-reativacao-confirmada-pelo-status-oficial.md)):
  - base elegível pelos status oficiais que a unidade configura. A regra confirmada pela diretora (P1 a P3 e T entram;
    A1 a A3 confirmam) vem preenchida e vale depois de salva. Tem filtros, retornos atrasados e os indicadores do PDF
    (base, em contato, reativadas no mês);
  - acompanhamento (plano de ação) com as etapas do PDF, contatos somente acréscimo e encerramento com motivo;
  - a reativação só é confirmada quando o status oficial no cadastro passa a um status ativo, na mesma transação, e
    publica `reativacao.confirmada`. "Pedido confirmado" num contato não reativa;
  - na web: tela de reativação, acompanhamento com as tarefas da consultora, configuração e uma seção no perfil da
    consultora. O app vem depois.
- **Universidade MK** (tela 09), no novo serviço de **desenvolvimento** (banco `central_desenvolvimento`, porta
  3337, [ADR 0026](docs/adr/0026-universidade-mk-no-servico-de-desenvolvimento.md)):
  - catálogo da unidade, que começa vazio. Os 7 cursos oficiais, com a categoria confirmada pela diretora, entram
    por um botão, só os que faltam. Cursos novos usam as mesmas seis categorias;
  - status de cada curso por consultora (sem registro, não realizado, concluído), com data de conclusão e
    observações. Marcar uma consultora não altera as outras, e quem nunca foi marcada está "sem registro";
  - curso arquivado sai do catálogo e fica somente leitura; nada é apagado, e o histórico guarda cada marcação;
  - na web: catálogo com filtros por categoria e situação, página do curso com as consultoras e o status de cada
    uma, seção no perfil da consultora com o progresso dela e o cartão "Cursos concluídos no mês" no painel;
  - até 100 cursos por unidade, para as listas virem inteiras numa resposta. O app vem depois.
- **Metas** (tela 11), no serviço de desenvolvimento ([ADR 0027](docs/adr/0027-metas-com-fechamento-mensal.md)):
  - meta mensal editável de pontos, inícios, ativas e A3, inclusive para meses futuros;
  - pontos realizados digitados a partir do relatório oficial, até a importação do Em Sintonia;
  - no mês atual, inícios, ativas e A3 lidos na hora da equipe (os mesmos números do painel);
  - fechamento do mês com os números confirmados por quem fecha. Mês fechado fica somente leitura até ser
    reaberto, e os meses fechados formam o histórico mensal;
  - marcos de carreira (qualificação, Diretoria, Carro Rosa...) com critério em texto, data-alvo e dia em que foram
    alcançados. O sistema não calcula elegibilidade oficial, porque os critérios ainda não foram confirmados no
    regulamento;
  - na web: tela de Metas com navegação por mês, últimos 12 meses e marcos. No painel, o cartão "Pontos do mês", e
    o cartão de inícios passa a usar a meta do mês quando gravada. Nada é apagado, e o histórico de alterações
    guarda cada mudança. O app vem depois.
- **Trilhas individuais** (tela 10), no serviço de desenvolvimento
  ([ADR 0028](docs/adr/0028-trilhas-com-plano-copiado-da-padrao.md)):
  - trilha padrão cadastrável pela diretora, que começa vazia: etapas em ordem (um dia cada), com tema, conteúdo,
    tarefa do dia e link (só `https://`). Até 20 trilhas por unidade e 60 etapas;
  - plano individual de uma consultora, que copia as etapas da trilha. Ajustar o plano não muda a trilha, e mudar a
    trilha não muda os planos já criados (critério de aceite do PDF). Tem objetivo, início, prazo e observações, e
    há um plano em andamento por consultora;
  - "assistiu x executou" em cada etapa do plano, com as datas (nunca no futuro) e observações;
  - na web: tela de Trilhas com os planos em andamento (progresso e prazo vencido) e as trilhas, páginas da trilha,
    do plano e de cada etapa, os botões "Assistiu hoje" e "Executou hoje" e a seção "Trilha individual" no perfil
    da consultora. Trilha e plano são arquivados, nunca apagados, e o histórico de alterações guarda cada mudança.
    O app vem depois.
- **Clientes** (tela 05, primeira parte: a ficha), no serviço de execução
  ([ADR 0030](docs/adr/0030-clientes-da-unidade-com-consentimento-de-ofertas.md)):
  - a cliente é da unidade; só a diretora e a administradora acessam (permissão `cliente`);
  - ficha sem texto livre e sem dado de saúde (LGPD, D5): nome, contatos e opções fechadas de tipo de pele,
    necessidades da pele, produtos de interesse e canal preferido, com termos de cosmético. As listas e o texto
    do consentimento foram aprovados por escrito em 10/12/2026;
  - o cadastro exige a confirmação de 18 anos ou mais; o servidor grava quando e quem confirmou, e as colunas já
    nascem NOT NULL;
  - consentimento de ofertas separado do canal preferido, num registro só de acréscimo: data e canal informados,
    texto aceito (montado pelo servidor com o nome que a unidade cadastra) e quando e por quem foi registrado;
  - na web: lista com busca, cadastro, ficha com o texto do consentimento e o botão "Copiar texto", histórico do
    consentimento, arquivar e desarquivar, e as configurações de clientes. Vendas, pós-venda e o app vêm depois.
- **Vendas** (tela 05, segunda parte), no serviço de execução
  ([ADR 0031](docs/adr/0031-vendas-com-catalogo-e-recebimentos.md)):
  - catálogo de produtos da unidade, com preço de venda e custo opcional, arquivado e nunca apagado;
  - venda a partir da ficha da cliente: dia da compra e de 1 a 50 itens, com quantidade, preço e custo da hora.
    Valores em centavos inteiros; total, recebido, saldo e situação calculados na leitura;
  - recebimentos em partes, nunca acima do que falta, com trava contra pagamentos simultâneos; o lançado por engano
    é removido e fica no histórico;
  - venda não se edita: é cancelada com o motivo (erro de lançamento, devolução ou desistência) e registrada de novo,
    com a ligação entre as duas. Na devolução e na desistência, o que foi recebido vira estorno, com dia e valor;
  - indicadores do mês lidos na hora, sem as canceladas: vendido, recebido no mês, a receber e lucro bruto (só com
    o custo de todos os itens). No painel, "Vendas do mês (R$)" e "A receber (R$)" ficam separados dos pontos;
  - permissões `produto` e `venda` para a diretora e a administradora, como as clientes. No banco, a aplicação
    só altera as colunas do cancelamento e da remoção do recebimento;
  - na web: lista de vendas por mês, nova venda com o total enquanto se digita, a venda com recebimentos e
    cancelamento, "Registrar de novo", o catálogo e a seção "Compras" na ficha da cliente. Pós-venda 2+2+2,
    reposição, indicações e o app vêm depois.
- **Painel** (tela 01): cartões de ativas (A1 + A2 + A3, regra confirmada pela diretora em 05/12/2026) e de
  consultoras em A3. Os cartões de consultoras e cada linha da tabela de status abrem a lista já filtrada, como
  pede o critério da tela.
- Listas de consultoras e de potenciais aceitam `ids=` (até 100) para outra tela buscar vários nomes de uma
  vez.
- `npm run infra:atualizar-bancos`: cria no PostgreSQL local os papéis e bancos que faltam (serviço novo) sem
  apagar dados. **Quem já tem o ambiente** deve rodar uma vez, depois `npm run configurar` e
  `npm run banco:migrar` ([docs/guias/como-rodar.md](docs/guias/como-rodar.md)).
- **Isolamento por unidade** com RLS forçado no PostgreSQL. Cada serviço verifica na partida que não
  roda como superusuário nem como dono das tabelas, e que toda tabela com `unidade_id` tem RLS.
- **Web** (Next.js 16): telas de entrar, definir senha, aceitar convite, escolher unidade, painel,
  consultoras, e equipe e acessos. Tem CSP com nonce e o mesmo domínio da API.
- **App** (Expo): telas de entrar, escolher unidade, início (só os módulos do papel), consultoras e potenciais
  (lista com indicadores e filtros, ligar e WhatsApp, registrar contato, cadastrar, editar e confirmar início).
  A sessão fica no armazenamento seguro do aparelho.
- **Ambiente local**:
  - Docker Compose com PostgreSQL e RabbitMQ;
  - perfil `completo` com todos os serviços em containers endurecidos e proxy Caddy;
  - segredos gerados por `npm run configurar`.
- **CI**: formato, lint com tipos, TypeScript estrito, testes com containers reais, auditoria de todas as
  dependências, análise estática de segurança com o Semgrep CE ([ADR 0023](docs/adr/0023-semgrep.md)) e build das
  imagens. Dependabot com espera de 7 dias nas atualizações de versão, e alertas e correções de segurança ligados.
- **Documentação**: arquitetura, 25 ADRs, segurança, dados, API, guias e requisitos.
- **Claude Code** ([AGENTS.md](AGENTS.md#no-claude-code)): um hook formata com o Prettier cada arquivo editado,
  e os comandos `/abrir-pr` e `/merge-prs` seguem o fluxo de PR do repositório.
- **Aviso de privacidade** ([texto](docs/seguranca/aviso-de-privacidade.md)): rascunho para consultoras, potenciais e
  clientes, com marcadores no lugar do e-mail de privacidade, dos nomes e dos provedores. Aguarda a leitura do
  responsável pelo projeto e do advogado e a aprovação do diretor; a tela vem depois dela.
- **Pedidos de titulares** ([ADR 0032](docs/adr/0032-pedidos-de-titulares.md)): contratos da exportação e da
  eliminação dos dados de uma pessoa em todos os serviços. Entram a permissão `titular` (só o papel diretora), o
  pedido identificado só por IDs, com protocolo e prazo de 15 dias, a exportação por assunto com o histórico de
  alterações e os eventos `titular.eliminacao_pedida` e `titular.eliminacao_concluida`. Rotas e telas vêm nos
  próximos PRs. O backup passa a ter uma lista de pedidos atendidos fora dos bancos, refeita na restauração
  ([deploy](docs/guias/deploy.md#backup-e-restauração)).
- **Exportação dos dados de uma titular (API)** ([ADR 0032](docs/adr/0032-pedidos-de-titulares.md)): a equipe, a
  execução e o desenvolvimento respondem em `GET /api/titulares/<serviço>/dados`, só para a diretora. Cada registro
  vem com os campos e o histórico de alterações completo, com o conteúdo copiado, sem cache e sem cópia no servidor.
  É o que a declaração completa do art. 19 precisa. A tela da web vem no próximo PR, e a identidade entra com os
  pedidos ([API](docs/api/referencia.md#titulares)). No histórico, quem alterou aparece pelo papel (diretora,
  administradora, consultora), nunca pelo nome, e os campos de quem registrou ficam de fora: o nome de outra pessoa
  não precisa chegar à titular. Para isso, o histórico de alterações dos três serviços passa a guardar o papel no
  momento da alteração (`usuario_papel`).
- **Vendas na exportação da titular** ([ADR 0032](docs/adr/0032-pedidos-de-titulares.md)): a execução passa a
  exportar a seção `vendas`, com as compras da cliente (também as canceladas), os itens e os recebimentos e estornos
  (também os removidos), cada um com o histórico. O custo unitário dos itens fica de fora: é quanto a consultora pagou
  pelo produto, segredo comercial dela e não dado da cliente (LGPD, art. 19, II). Os campos do item saem de uma lista
  fechada, para um campo novo não vazar sem revisão ([execução](docs/servicos/execucao.md#titulares)).
- **Exportação dos dados de uma titular (web)**: "Exportar dados (LGPD)" aparece para a diretora na ficha da
  consultora, do potencial e da cliente. A página junta a equipe, a execução e o desenvolvimento e mostra a
  declaração completa por assunto, com dados, origem, finalidade, base legal, prazo, compartilhamento, o histórico de
  alterações (com o papel de quem alterou) e o que fica por obrigação legal. Os textos fixos aguardam a leitura do
  responsável pelo projeto e do advogado. Ela pode ser impressa ou salva em PDF, sem o menu, e o arquivo JSON
  (portabilidade) é montado no navegador. Os textos fixos vêm de `DECLARACAO_DOS_ASSUNTOS`, nos contratos. A página
  pede que a diretora revise os textos livres antes de enviar, porque eles podem citar outras pessoas.
- **`scripts/verificar.mjs`**: roda as mesmas etapas do `npm run verificar` (lidas do `package.json`), mostra só o
  resumo e o final de cada falha, e grava a saída completa em `.claude/verificar.log`. Sem Docker, marca o test
  como falha com a mensagem "Docker não está rodando", em vez do erro longo do Testcontainers.
- **Base da manutenção dos dados pessoais** ([ADR 0029](docs/adr/0029-retencao-por-anonimizacao.md),
  [ADR 0032](docs/adr/0032-pedidos-de-titulares.md#lista-de-unidades-da-manutenção-atualização-de-15122026)):
  - **Papéis:** a equipe, a execução e o desenvolvimento ganham o `<serviço>_manutencao`, sujeito ao RLS, e o
    `<serviço>_lista_unidades`, sem login e com BYPASSRLS;
  - **Lista de unidades:** sai da função `manutencao.unidades_com_dados()` do próprio banco, e não da identidade.
    O dono dela é o `_lista_unidades`, que só lê a coluna `unidade_id`. Ela devolve só IDs, e só o papel de
    manutenção a executa;
  - **`npm run manutencao:reter`** (`dist/manutencao/reter.js`) confere a segurança do banco, como a API na
    partida, e roda as tarefas unidade a unidade, sob o RLS. As tarefas de anonimização entram nos próximos PRs;
  - **Partida dos serviços:** agora recusa o papel que pode apagar ou alterar o histórico de alterações.

  Quem já tem o ambiente local: rode `npm run infra:atualizar-bancos` (cria os papéis novos) antes do
  `npm run banco:migrar`, e `npm run configurar` (acrescenta `BANCO_URL_MANUTENCAO` aos `.env`).

- **Consumo dos pedidos de eliminação** ([ADR 0032](docs/adr/0032-pedidos-de-titulares.md#consumo-dos-pedidos-de-eliminação-atualização-de-15122026);
  [eventos](docs/arquitetura/eventos.md#consumo)):
  - **Consumidor no núcleo** (`ConsumidorRabbitMq`): confirmação manual, uma mensagem por vez. O efeito e o registro de
    "já processado" ficam na mesma transação, com a unidade do envelope e sob o RLS. Ele só aceita o evento publicado
    pelo serviço dono, conferido pelo `user-id` que o RabbitMQ valida. O que foge do contrato vai para a fila de
    mortos; com o banco fora do ar, a mensagem volta para a fila;
  - **`anonimizacao_pendente`** em equipe, execução e desenvolvimento: o tratador de `titular.eliminacao_pedida` só
    anota quem anonimizar (só IDs, um por pedido). A aplicação só tem INSERT; a manutenção lê e apaga. A lista de
    unidades da manutenção passa a incluí-la;
  - **RabbitMQ:** filas `<serviço>.eventos` e `<serviço>.eventos.dlq` e usuários `execucao` e `desenvolvimento`,
    cada um lendo só a própria fila. As mensagens publicadas passam a levar o `user-id` do serviço;
  - **Execução e desenvolvimento** ganham a caixa de saída (`nest_outbox`) e a variável `MENSAGERIA_URL`;
  - **Testes:** o RabbitMQ dos testes de integração carrega o `infra/rabbitmq/definicoes.json`, a mesma topologia do
    ambiente local.

  Quem já tem o ambiente local: `npm run configurar` (acrescenta `MENSAGERIA_URL` aos `.env` da execução e do
  desenvolvimento), `docker compose restart mensageria` (carrega as filas e os usuários novos) e
  `npm run banco:migrar`.

- **Ambiente de demonstração** ([guia](docs/guias/demonstracao.md), [ADR 0033](docs/adr/0033-ambiente-de-demonstracao.md)):
  temporário, para mostrar o sistema pela web. Roda no computador do responsável com o compose do projeto, sem porta
  publicada, por um túnel da Cloudflare e protegido pela Cloudflare Access. `infra/demo/subir-local.sh` gera segredos
  novos, sobe a stack e carrega dados fictícios; `infra/demo/remover-local.sh` apaga tudo. O seed
  fica no alvo `demo` do `servicos/Dockerfile`, fora da imagem de produção. Com `AMBIENTE=demo`, a web mostra em todas
  as telas o aviso "Ambiente de demonstração: use só dados fictícios.".
  O link do diretor é gerado na hora do uso (`infra/demo/link.sh`).
  Os segredos cobrem todo papel do banco com login (inclusive o `<serviço>_manutencao`), todo usuário do RabbitMQ e o
  registro imutável (MinIO), conferidos por teste com o SQL de init, o `definicoes.json` e o `docker-compose.yml`: o
  teste também falha se uma senha de exemplo (`-dev`) ou uma porta publicada do compose sobrar na demonstração.

### Mudou

- **O fuso da unidade nas telas vem de um lugar só** ([pendências](docs/requisitos/pendencias.md)): a web tinha oito
  formatadores de data e hora iguais, e sete deles escreviam `'America/Sao_Paulo'` à mão em vez de usar o
  `FUSO_HORARIO_DA_UNIDADE` dos contratos. Agora o `formatarMomento` de `apps/web/src/lib/momento.ts` é o único que
  monta esse formato, com teste próprio (`momento.spec.ts`); as telas de potencial, consultora, compromisso, tarefa,
  cliente, equipe e a exportação de titulares passaram a chamá-lo. O `formatarMomento` saiu do `lib/reativacao.ts`,
  de onde já era importado por vendas, metas e um componente. A agenda continua formatando em UTC de propósito, porque
  guarda dia e hora no relógio da unidade ([ADR 0024](docs/adr/0024-dia-e-hora-no-relogio-da-unidade.md)). Quando o
  fuso passar a ser por unidade, muda num arquivo só. Apontado na revisão de 04/12/2026.
- **App no Expo 58.1.4, atualizado à mão** ([dependências](docs/seguranca/dependencias.md#pacotes-que-seguem-o-expo-sdk)):
  `expo` 58.1.4, `expo-router` 58.1.1, `react-native` 0.88.2, `react-native-screens` 4.31.0, `@expo/metro-runtime`
  58.0.19, `expo-secure-store` 58.0.4 e `expo-status-bar` 58.0.6. Feito em dois passos. O 58.1.3 entrou em 22/12 e
  substituiu o PR #106 do Dependabot, que subia o `expo` sem os três pacotes cujas faixas a nova versão mudou. O 58.1.4
  entrou em 26/12, quando ele e o `expo-router` 58.1.1 chegaram a 7 dias. O guia passa a exigir o
  `npx expo install --check` em todo PR do grupo `expo`. Ele também explica o check offline, para quando a lista da
  internet pede versão com menos de 7 dias, e diz quando a atualização está pronta.
- **Imagem do MinIO com atualização manual e fonte única** ([dependências](docs/seguranca/dependencias.md#imagem-do-minio)):
  o Dependabot ignora o `chainguard/minio` (propunha o digest do dia, e a ADR 0032 exige 7+ dias), e os testes da
  identidade e o ponta a ponta leem a imagem do serviço `registro` do `docker-compose.yml`
  (`scripts/imagem-do-registro.mjs`), com teste que falha se as duas divergirem. Digest trocado para o build de
  14/12/2026, o mais novo com 7+ dias e sem falha com correção no Trivy em 21/12/2026.
- A guarda de consultas simultâneas dos testes de integração (`test/recusar-consultas-simultaneas.ts`, nos quatro
  serviços com banco) confere também no fim do arquivo, depois do `afterAll` do teste: antes, uma consulta
  simultânea na limpeza passava sem falhar ([testes](docs/guias/testes.md)).
- O GitHub apaga a branch do PR depois do merge ("Automatically delete head branches"). As branches de PRs já
  mesclados foram apagadas ([ADR 0022](docs/adr/0022-seguranca-da-ci.md)).
- **`titular.eliminacao_pedida` leva o protocolo do pedido** (obrigatório), guardado na pendência
  (`anonimizacao_pendente.protocolo`). A migração falha numa base local que ainda tenha pendências: apague-as antes.
- As filas de mortos dos consumidores (`<serviço>.eventos.dlq`) descartam a mensagem depois de 30 dias, pela policy
  `filas-de-mortos-30-dias` do `infra/rabbitmq/definicoes.json`. Um pedido de eliminação recusado leva os IDs da
  pessoa, e a eliminação não alcança o RabbitMQ ([ADR 0032](docs/adr/0032-pedidos-de-titulares.md)). Policy, e não
  argumento da fila, porque o RabbitMQ recusa redeclarar uma fila existente com outro argumento. Teste no
  `servicos/equipe/test/consumo.e2e-spec.ts`.
- O `infra/demo/subir-local.sh` constrói as imagens uma por vez, com até 3 tentativas cada. Com as seis em paralelo,
  o Docker Desktop perdeu conexões com o registro do npm e o build caiu depois de 30 min
  ([guia](docs/guias/demonstracao.md#problemas-comuns)).
- A coordenação entre sessões do Claude Code passa a ser a issue fixada "Handoff" (#64)
  ([AGENTS.md](AGENTS.md#no-claude-code)). O `.claude/handoff.md` existia só na worktree de quem o escrevia e não
  chegava às outras máquinas. A issue vale para qualquer clone e não leva dado pessoal. O hook e a skill do handoff
  passam a morar no repositório (`.claude/hooks/load-handoff.mjs` e `.claude/skills/handoff/`), para todas as
  máquinas rodarem o mesmo código. O hook injeta o corpo da issue e só os comentários dos donos do repositório:
  comentário de outra conta não entra no contexto do modelo. Sem a issue, ou se o `gh` falhar, ele lê o
  `.claude/handoff.md`, que por isso continua no `.gitignore`. Testes em `npm run test:scripts`.
- O `.prettierignore` passa a listar só arquivos gerados: saídas de build e de teste (agora também `build`), o
  `package-lock.json` e o `drizzle/meta`. Saem o `node_modules`, que o Prettier já ignora, e os `.sql`, `.png` e
  `.pdf`, que ele não formata ([qualidade](docs/guias/qualidade.md)).
- **Telefone com máscara** na web (consultoras, potenciais e clientes) e no app (potenciais): "(11) 91234-5678"
  enquanto se digita, e as fichas mostram o telefone no mesmo formato. A API aceita só 10 ou 11 dígitos (DDD +
  número) e guarda só os dígitos; código do país e "+" passam a ser recusados. O código do país sai só quando o número
  é colado inteiro, com ou sem "+" ("5511912345678" vira "(11) 91234-5678"): 12 ou 13 dígitos começando por 55. Na
  digitação nenhum dígito sai, para um dígito a mais num número com DDD 55 não virar outro número: com mais de 11
  dígitos, o campo mostra os dígitos e o salvar recusa. O app não tem evento de colagem e trata como colado o número
  que chega inteiro num campo vazio. As mesmas funções para a web e o app (`mascararTelefone`,
  `mascararTelefoneColado`, `mascararTelefoneNoCampo` e `formatarTelefone`, em `@central/contratos`), com testes.
- **LGPD aprovada** (atualização de 10/12/2026): o diretor, controlador desta unidade, aprovou por escrito as
  decisões D1 a D8, a ficha da cliente e o teste de balanceamento. A Mary Kay liberou o uso dos dados do Em
  Sintonia, e o contrato de operador e a revisão jurídica foram concluídos. Os documentos gerais da LGPD, o ADR 0029
  e as pendências trocam "aguardando aprovação" pela data, e esses itens saem dos bloqueios da importação. Falta,
  para importar: a exportação e a eliminação, o aviso de privacidade (texto novo, aguardando aprovação do diretor) e
  a maioridade obrigatória. As provas ficam fora do repositório.
- **Pendências da LGPD** ([pendências](docs/requisitos/pendencias.md#lgpd)): a revisão jurídica de 10/12/2026 não
  cobriu o aviso de privacidade nem a declaração completa entregue à titular, que vão ao advogado junto com a
  pergunta do registro de acesso depois da eliminação. Os itens de produção (plataforma, backup com teste de
  restauração, MFA, proteção da `main` e varredura das imagens) passam a bloquear a importação: dados reais só entram
  em produção.
- Os campos de texto livre sobre uma pessoa mostram o mesmo aviso, na web e no app: "Não anote informações de saúde,
  como alergias, gestação, medicamentos ou condições de pele." O texto vem de `AVISO_DE_DADOS_SENSIVEIS`, em
  `@central/contratos`. Ganharam o aviso a resposta dos contatos (potenciais e reativação), as observações do plano
  de reativação, o motivo do encerramento, o resultado da tarefa e as observações do registro de curso. Motivo: o
  sistema não registra dados de saúde ([LGPD](docs/seguranca/lgpd.md#campos-de-texto-livre)).
- O cadastro de potencial (web e app) pede a confirmação de que a pessoa tem 18 anos ou mais, sem pedir a data de
  nascimento. A API exige `maioridadeConfirmada: true` no `POST /api/potenciais` e guarda só quando e quem confirmou
  (`maioridadeConfirmadaEm` e `maioridadeConfirmadaPor` na resposta). Motivo: menores de 18 anos não entram no
  sistema ([LGPD](docs/seguranca/lgpd.md#dados-sensíveis-e-menores)).
- O filtro de status da lista de consultoras aceita vários códigos separados por vírgula (`status=A1,A2,A3` traz
  as ativas) e oferece os status confirmados (A1 a A3, P1 a P3, T e N). Um código só funciona como antes.
- Na lista de consultoras, a opção "Ativas" do filtro de situação, que mostrava o cadastro não arquivado, passou a
  se chamar "Não arquivadas", para não confundir com as ativas do status oficial. Na API, `situacao=ativas` não
  mudou.
- No perfil da consultora, o botão que tira o cadastro do arquivo passou de "Reativar" para "Desarquivar", para não
  confundir com a reativação da tela 04. A rota (`/reativar`) e o evento (`consultora.reativada`) ficam como estão.
- A API, inicialmente planejada como monólito modular, passou a ser um conjunto de microsserviços antes
  do primeiro lançamento ([ADR 0005](docs/adr/0005-microsservicos.md)).
- O Zod agora vem configurado do pacote de contratos (português e sem compilação em tempo de execução), em
  vez de uma chamada no ponto de entrada de cada aplicação ([ADR 0020](docs/adr/0020-zod-sem-compilacao.md)).
  Isso corrige as mensagens em inglês nos formulários da web e a violação de CSP nas telas com formulário.
  Importar `zod` direto falha no lint.
- Erros vindos do framework ou de bibliotecas (sem `codigo`) saem com texto padrão em português. A recusa
  de CSRF ganhou o código `ORIGEM_RECUSADA` ([docs/api/erros.md](docs/api/erros.md)).
- No Docker Compose, banco, mensageria e proxy também voltam sozinhos quando o Docker reinicia; antes, os
  serviços ficavam em loop de reinício sem o banco.
- Na web, textos longos sem espaço (nomes, e-mails) quebram em vez de alargar a página no celular, e as
  tabelas rolam dentro do próprio cartão.
- Na web, campos lado a lado não se esticam mais quando o vizinho mostra ajuda ou erro, e um aviso solto na
  página (ex.: "Início confirmado") não encosta mais no bloco seguinte.
- A CI deixou de rodar o CodeQL e a revisão de dependências. Em repositório privado, os dois exigem licença
  paga do GitHub, e os termos do CodeQL não permitem usá-lo em CI sem ela
  ([ADR 0022](docs/adr/0022-seguranca-da-ci.md)). No lugar, a auditoria passou a cobrir também as dependências
  de desenvolvimento, e os alertas e as correções de segurança do Dependabot foram ligados. A análise estática
  de segurança passou para o Semgrep CE ([ADR 0023](docs/adr/0023-semgrep.md)).
- O `npm run dev` roda o npm pelo próprio Node, sem shell (apontado pelo Semgrep). Rodar `node scripts/dev.mjs`
  direto agora avisa para usar o `npm run dev`.
- `npm run lint`, `npm run typecheck` e `npm test` compilam antes os pacotes e os serviços
  (`npm run compilar`). Num checkout limpo, como o da CI, o lint e o typecheck falhavam sem o `dist`.
- O repositório passou da conta pessoal para a organização `central-diretorado` no GitHub, no plano Free e sem
  licença paga ([ADR 0022](docs/adr/0022-seguranca-da-ci.md)). Repositório privado nesse plano não tem proteção
  de branch, então a CI verde antes do merge vale por regra do projeto. O [SECURITY.md](SECURITY.md) deixou de
  indicar o relato privado do GitHub, que só existe em repositório público.
- `npm run configurar` passou a acrescentar, nos `.env` que já existem, as variáveis novas do `.env.exemplo`
  (ex.: `EXECUCAO_URL` no gateway), sem mudar nenhum valor. Antes, quem já tinha o ambiente ficava com o
  serviço recusando a partida até editar o `.env` à mão. Segredo novo não é gerado assim: o script avisa e
  pede `--forcar`.
- O painel abre com um aviso no lugar dos indicadores de consultoras e do funil quando a equipe está fora do
  ar, como já fazia com as tarefas. Antes, a página inteira dava erro
  ([ADR 0021](docs/adr/0021-referencias-entre-servicos-por-id.md)).
- O resumo do funil de potenciais faz as consultas uma depois da outra. Elas iam juntas pela conexão única da
  transação: o driver pg 8 só avisa, e o 9 recusaria. Os testes de integração dos serviços com banco agora
  falham quando isso acontece ([docs/guias/testes.md](docs/guias/testes.md#regras)).
- O transporte do RabbitMQ (`packages/nucleo`) perdeu o método `aguardarConexao`, que nenhum código chamava. Ele
  aceitava um tempo-limite, mas não o aplicava: com o RabbitMQ fora do ar, quem chamasse ficaria parado até a
  conexão voltar. A versão nova do oxlint-tsgolint recusou o `void` que escondia o parâmetro sem uso.
- O Dependabot deixou de abrir PR de `react`, `react-dom` e `react-native`: eles sobem junto com o Expo SDK, que
  fixa a versão exata dos três (o React Native traz o renderizador do React compilado com ela). Na web, o App Router
  roda o React que vem dentro do Next
  ([docs/seguranca/dependencias.md](docs/seguranca/dependencias.md#pacotes-que-seguem-o-expo-sdk)).
- O Dependabot passou a propor só correções para os pacotes do Expo (`expo`, `expo-*`, `@expo/*` e
  `react-native-*`). O SDK aceita só correções deles dentro da versão, e uma versão nova do `expo` pode mudar essas
  faixas. Versão menor ou maior vem na atualização do Expo feita à mão
  ([docs/seguranca/dependencias.md](docs/seguranca/dependencias.md#pacotes-que-seguem-o-expo-sdk)).

### Corrigido

- **`remover-local.sh` com `.env.demo` de versão antiga** ([guia](docs/guias/demonstracao.md#remoção)): o
  `docker compose down` falhava ao interpolar o compose (faltavam as senhas criadas depois, como as do registro
  imutável), e o `set -e` encerrava o script antes da limpeza pelo rótulo `central-demo`. Nada era apagado. Agora a
  falha do compose vira um aviso, e a limpeza segue pelo rótulo, que já cobria o caso sem `.env.demo`. Achado ao
  remover a demonstração de 12/12 em 26/12/2026.

- **Demonstração com túnel criado pela linha de comando.** O cloudflared do `compose.demo.yml` passa a ter
  `TUNNEL_URL=http://proxy:8080`: o túnel criado com `cloudflared tunnel create` não tem configuração no painel e, sem
  isso, não sabia para onde entregar. No túnel criado pelo painel nada muda (o destino de lá prevalece). O
  `subir-local.sh` também deixa de parar no meio quando a entrada acaba (EOF) numa pergunta: a resposta vira vazia e a
  validação seguinte barra o que for obrigatório, com a mensagem certa ([guia](docs/guias/demonstracao.md)).
- **Banco indisponível responde 503, não 500.** Quando o PostgreSQL recusa, derruba ou demora a abrir uma conexão
  (fora do ar, reiniciando, sem conexões livres ou lento demais), o serviço responde 503 `INDISPONIVEL` com
  `Retry-After: 5` e registra "Banco indisponível na requisição", em vez de 500 "Erro não tratado". O cliente sabe que
  pode tentar de novo, e o alerta separa falha de operação de defeito do código. O tempo para abrir uma conexão, antes
  fixo em 5 s, vira a variável opcional `BANCO_TEMPO_PARA_CONECTAR_MS` (padrão 5000).
- **500 intermitente no ponta a ponta da agenda.** Com o Docker sob carga (outra stack no ar, build de imagens), abrir
  uma conexão nova com o PostgreSQL dos testes passava dos 5 s, e a requisição que estivesse conectando falhava (às
  vezes o `POST /api/agenda`, às vezes o `POST /api/consultoras`). Os testes de integração e o ponta a ponta usam
  agora 15 s.
- **Log de consulta que falhou sem SQLSTATE** (por exemplo, a conexão caiu no meio): o `descreverErroParaLog`
  registrava a mensagem do Drizzle, que traz o SQL e os parâmetros. Agora registra só a causa.
- A imagem Docker da identidade não subia: faltava o `@better-auth/expo`. Como o app mobile usa o mesmo pacote, o
  npm o instala dentro de `servicos/identidade/node_modules`, e a imagem final só copiava o `node_modules` da raiz. O
  `servicos/Dockerfile` passa a copiar também o `node_modules` do próprio serviço (o `mkdir -p` garante a pasta nos
  serviços que não têm dependência ali). A CI só constrói as imagens, sem executá-las, por isso não pegou; apareceu ao
  subir a imagem para o ambiente de demonstração.
- Um serviço que publica eventos (hoje, a equipe) caía se o canal do RabbitMQ falhasse durante a conexão: o
  `TransporteRabbitMq` não escutava o evento `error` do canal, e o Node trata `error` sem ouvinte como exceção. Agora a
  falha vai para o log (sem a URL, que tem a senha) e a biblioteca refaz o canal. Apareceu num seed que terminava antes
  de o canal conectar.
- O `npm run verificar` não depende mais do `.vscode/settings.json`, que é de cada pessoa e não está no git. O
  `.gitignore` deixou de abrir exceção para ele, e o Prettier, que segue o `.gitignore`, deixou de conferi-lo. Só
  o `.vscode/extensions.json` continua podendo ser versionado.
- Na confirmação de início de um potencial (web), vincular sem escolher a consultora mostrava "Identificador
  inválido.". Agora mostra "Escolha a consultora.", como no app.
- `npm run banco:migrar` funciona num clone novo. Ele compilava só os serviços, mas eles importam
  `@central/contratos` e `@central/nucleo`, que exportam a pasta `dist/`, inexistente antes da primeira compilação
  ("Cannot find module '@central/nucleo/http'"). Agora compila os pacotes antes, como o `npm test` já fazia.
- Um serviço caía quando o PostgreSQL encerrava uma das conexões do pool: a transação esquecida aberta por mais de
  30 s (`idle_in_transaction_session_timeout`), um reinício do banco ou um `pg_terminate_backend`. O node-postgres
  emite `error` no cliente em uso e no pool, e nenhum dos dois tinha ouvinte; o Node trata `error` sem ouvinte como
  exceção. Agora o `criarPool` (`packages/nucleo`) registra a queda no log (sem a URL, que tem a senha), a consulta
  em andamento falha com o próprio erro e o pool descarta a conexão e abre outra no próximo uso.
- Os testes da equipe e o ponta a ponta falhavam quando o RabbitMQ levava mais de 30 s para subir, o limite fixo do
  `RabbitMQContainer`. Agora esperam o healthcheck do container, que passa quando a porta AMQP aceita conexão, até o
  limite de `TESTES_LIMITE_RABBITMQ_S` (padrão 120 s). O healthcheck testa a porta com `nc`: com o
  `rabbitmq-diagnostics`, a CLI às vezes criava o cookie do Erlang antes do broker, e ele caía na partida
  ([testes](docs/guias/testes.md#rabbitmq-nos-testes)).

### Segurança

- **Varredura de vulnerabilidades das imagens com o Trivy** ([ADR 0034](docs/adr/0034-trivy-nas-imagens.md)): cada
  imagem que a CI constrói passa pelo Trivy, e HIGH ou CRITICAL com correção disponível barra o PR. Toda terça (e à
  mão), o workflow "Vulnerabilidades das imagens" varre as imagens da `main` e a do MinIO, lida do
  `docker-compose.yml` (achado nela é o gatilho para a atualização manual do digest), sem barrar, e abre, atualiza ou
  fecha uma issue com o total por severidade. Como o repositório é público, log, PR e issue mostram só contagens; o
  SARIF completo vai para a aba Security no push na `main` e na varredura semanal ([SECURITY.md](SECURITY.md)).
  Exceções no `.trivyignore`, cada uma com data de revisão e motivo, conferidas pelo
  `scripts/verificar-trivyignore.mjs`.
- **`apk upgrade` no estágio final das imagens dos serviços e da web** ([ADR 0011](docs/adr/0011-containers.md)): traz
  as correções do Alpine que a imagem base `node` ainda não incorporou. Essa camada deixa de ser fixada pelo digest.
- **Imagens dos serviços e da web sem npm** ([ADR 0011](docs/adr/0011-containers.md)): o npm e o npx são apagados no
  estágio final, porque o processo roda com `node` e o npm da imagem base traz dependências próprias com falhas que a
  imagem ainda não corrigiu. Imagem base `node:26-alpine` atualizada para o build de 04/12/2026 (Alpine 3.25), com 7+
  dias. A matriz das imagens na CI tem `fail-fast: false`, para a falha de uma não esconder as outras.
- **`plist` 5.0.1 forçado em `overrides`** ([dependências](docs/seguranca/dependencias.md#correção-de-segurança-urgente-exceção-à-idade-mínima)):
  um alerta alto no `plist` abaixo de 5.0.1, que só vem da ferramenta de configuração do app (`@expo/config-plugins`),
  fazia o `npm audit` da CI barrar todo PR. A versão corrigida é maior; o `simple-plist`, que pede a 3.x, funciona com
  ela.
- **Imagens dos serviços só com o que o serviço usa**
  ([ADR 0011](docs/adr/0011-containers.md#atualização-de-19122026-dependências-de-produção-são-só-as-que-o-serviço-alcança)):
  o `npm ci --omit=dev` mantinha os peers opcionais do better-auth e do `@better-auth/expo` que já estão no lockfile,
  e a imagem de cada serviço levava o Next.js, o React, o vitest, o vite, o typescript, o drizzle-kit (com o esbuild
  0.18 do risco aceito) e o Expo, sem que nada os executasse. O `scripts/podar-dependencias.mjs`, no estágio de
  dependências de produção do `servicos/Dockerfile`, apaga o que os workspaces da imagem não alcançam pelas
  dependências obrigatórias e falha se faltar uma delas. Na simulação, o `node_modules` da identidade caiu de 919 MB
  para 67 MB.

- **Guia dos PRs de segurança do Dependabot** ([dependências](docs/seguranca/dependencias.md#pacotes-que-seguem-o-expo-sdk)):
  o `ignore` sem `versions` do `.github/dependabot.yml` não barra correção de segurança, então PR de segurança de
  `react`, `react-dom` e `react-native` pode vir e não deve entrar (a versão é a exata do Expo SDK); PR de outro pacote
  do Expo só entra depois do `npx expo install --check`. Novo "Alerta sem PR": o que fazer quando a correção está fora
  da faixa que o pacote acima aceita, caso dos 5 alertas abertos, todos nos riscos aceitos.
- **Repositório público** desde 17/12/2026, por decisão do responsável ([ADR 0022](docs/adr/0022-seguranca-da-ci.md)):
  - o **gitleaks** roda na CI e varre o histórico inteiro atrás de segredos; as exceções ficam no `.gitleaks.toml`,
    presas a um arquivo e a um valor ([docs/guias/qualidade.md](docs/guias/qualidade.md#gitleaks));
  - o hook do handoff injeta só os comentários da conta do responsável na issue #64: com o repositório público,
    qualquer conta pode comentar, e comentário vira contexto do modelo. Antes valia qualquer dono da organização;
  - o README diz que não há licença de uso (todos os direitos reservados), e o SECURITY.md manda relatar
    vulnerabilidade pelo relato privado do GitHub;
  - ligados no GitHub em 17/12/2026: a regra "Proteção da main" (PR obrigatório, os 9 checks da CI, do Semgrep e do
    gitleaks verdes, sem push forçado nem exclusão, sem exceção para ninguém), o secret scanning com push protection,
    a aprovação de toda execução de workflow vinda de fork e o relato privado de vulnerabilidade. A regra de merge do
    [CONTRIBUTING](CONTRIBUTING.md#fluxo-de-trabalho) deixa de valer só por combinação.
- `cross-spawn` forçado na versão 7.1.2, que corrige duas falhas de injeção de comando no Windows
  (GHSA-ghv9-86vm-4v8m, crítica; GHSA-w3gc-668g-rf8f, alta). A 7.1.0, forçada antes, só corrigia a primeira.
  A exceção temporária à idade mínima de pacotes, que permitiu instalar a correção antes dos 7 dias, saiu quando a
  7.1.2 passou desse prazo ([docs/seguranca/dependencias.md](docs/seguranca/dependencias.md)).
- A CI confere o lockfile antes de instalar. Barra a versão que entra com menos de 7 dias de publicada e o pacote
  fora do endereço do registro. O `npm ci` não aplicava a idade mínima a versões que já vinham no lockfile
  ([docs/seguranca/dependencias.md](docs/seguranca/dependencias.md#verificação-do-lockfile-na-ci)).
