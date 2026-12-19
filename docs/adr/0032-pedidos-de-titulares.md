# 0032 — Pedidos de titulares: exportação e eliminação em todos os serviços

- Situação: Aceita
- Data: 2026-12-10 (atualizada em 2026-12-15: a lista de unidades da manutenção vem de cada serviço, e o consumo dos
  pedidos confere quem publicou; em 2026-12-18: a eliminação na manutenção e o registro do pedido, com duas entradas
  na lista de pedidos atendidos)

## Contexto

A LGPD dá à titular o direito de acessar, copiar e eliminar os seus dados, e de se opor ao legítimo interesse (art.
18). A resposta completa tem prazo de 15 dias (art. 19, II; decisão D8, aprovada em 10/12/2026). O
[lgpd.md](../seguranca/lgpd.md#atendimento-a-titulares) marcava a exportação e a eliminação como "a construir", e
as duas precisam estar prontas antes de importar dados reais.

O [ADR 0029](0029-retencao-por-anonimizacao.md) já decidiu como se anonimiza: um papel de manutenção por serviço, a
limpeza do histórico de alterações, a propagação por evento e um registro de exclusões fora dos bancos. Faltava
decidir:

- quem registra o pedido e onde fica a prova de que ele foi atendido, sem guardar o que foi apagado;
- como identificar a mesma pessoa em quatro serviços, que se referem a ela só pelo ID
  ([ADR 0021](0021-referencias-entre-servicos-por-id.md));
- o formato da exportação;
- o que fazer com a conta de acesso, cujas sessões guardam o registro de acesso que o Marco Civil (art. 15) manda
  guardar por 6 meses. Hoje, apagar a conta apaga as sessões em cascata (`session.user_id` com `ON DELETE CASCADE`);
- como uma restauração de backup não traz de volta um pedido já atendido.

Hoje nenhum serviço consome eventos, a aplicação não tem permissão para apagar dado de negócio, e a mensageria guarda
o conteúdo dos eventos que falham (`nest_outbox.dead_letters`), inclusive o nome e o código MK da consultora.

## Decisão

### Quem registra e o registro do pedido

- **Só o papel diretora** registra pedidos e gera a exportação (`titular: ['ler', 'registrar']`). A administradora
  não. Quem dirige a unidade responde por ela como controlador.
- **Identidade confirmada:** a diretora confirma que quem pediu é a titular, pelo contato que já está no cadastro. O
  pedido não é gravado sem essa confirmação.
- **A pessoa é identificada só por IDs:** `consultoraId`, `potencialId`, `clienteId` e `contaId`, com ao menos um. A
  mesma pessoa pode ter mais de um cadastro, como o potencial que virou consultora. A web oferece os cadastros
  ligados, e a diretora escolhe.
- **O pedido fica na identidade**, na tabela `pedido_de_titular`, com RLS por unidade. Guarda:
  - o protocolo, o tipo (acesso, eliminação ou oposição aceita) e os IDs da pessoa;
  - quando foi recebido, o prazo (15 dias corridos), a situação e quem registrou;
  - o andamento de cada serviço, só com contagens de registros anonimizados e apagados;
  - quando e por quem a resposta foi enviada.

  Não guarda nome, contato nem texto livre, e fica 5 anos. O protocolo vai na resposta à titular: é ele que prova o
  atendimento, sem guardar o que foi apagado.

- **Lista de pedidos atendidos fora do backup comum.** Cada pedido que elimina grava também o protocolo, a unidade, os
  IDs da pessoa e a data no armazenamento só de acréscimo do operador, o mesmo do registro de exclusões do ADR 0029.
  Essa lista fica 5 anos.

### Exportação

- Cada serviço tem uma rota só de leitura, `GET /api/titulares/<serviço>/dados?consultoraId=...`. Ela roda com o
  papel da aplicação, dentro de `naUnidade`, com filtro por `unidade_id`, e exige `titular:ler`. Um ID de outra
  unidade não acha nada.
- A resposta (`exportacaoDoServicoSchema`) traz seções por assunto. Cada registro vem com os campos e com o
  histórico de alterações, inclusive o conteúdo copiado. Os registros de consentimento de ofertas entram todos,
  concessões e revogações.
- **Quem alterou aparece pelo papel, não pelo nome.** O nome de quem dirige a unidade ou de outra pessoa da equipe
  não precisa chegar à titular. Por isso o histórico guarda também o papel no momento da alteração
  (`registro_auditoria.usuario_papel`, que `naUnidade` preenche a partir do token), e a exportação deixa de fora
  os campos de quem registrou (`registradoPor`, `registradoPorNome` e semelhantes).
- A web junta as quatro respostas e gera, no navegador:
  - `dados-<protocolo>.json`, legível por máquina (portabilidade, art. 18, V);
  - a declaração completa, para imprimir ou salvar em PDF. Ela traz os dados por assunto, com origem, finalidade,
    base legal, prazo e compartilhamento, e o que fica por obrigação legal. Esses textos vêm de uma tabela fixa no
    pacote de contratos, igual ao inventário do `lgpd.md`.
- O servidor não guarda cópia, e as respostas saem com `Cache-Control: no-store`.
- Texto livre pode citar outras pessoas. A tela pede que a diretora revise antes de enviar.

### Eliminação (pedido de eliminação ou oposição aceita)

1. **Na hora do pedido, na identidade**, numa só transação:
   - se a pessoa tem conta só nesta unidade: copia o registro de acesso (ID da conta, IP e horários das sessões)
     para a tabela `registro_de_acesso` e apaga a conta. A cascata leva as sessões, as credenciais e o vínculo com a
     unidade. O login fica bloqueado e as sessões, revogadas na hora;
   - se a conta também é de outra unidade, que é outro controlador: só remove o vínculo com esta unidade, o que já
     corta o acesso na próxima requisição. A conta continua para a outra unidade;
   - apaga os convites desta unidade para o e-mail da conta;
   - grava o pedido e publica `titular.eliminacao_pedida`, só com IDs, pela caixa de saída.
2. **Em cada serviço**, o consumidor roda com o papel da aplicação e só grava a pendência em `anonimizacao_pendente`,
   junto com o registro de "já processado" (`OutboxInbox`). Serão os primeiros consumidores do sistema.
3. **A manutenção do serviço** (`dist/manutencao/reter.js`, papel `<serviço>_manutencao`, ADR 0029) roda a cada 15
   minutos, unidade a unidade. Ela:
   - anonimiza ou apaga conforme a tabela abaixo;
   - apaga o conteúdo copiado no histórico de alterações desses registros;
   - troca o nome de autor da conta removida por "Conta removida" e mantém o ID;
   - apaga as `dead_letters` que citam os IDs;
   - grava o registro de exclusões;
   - publica `titular.eliminacao_concluida` com as contagens.
4. **A identidade** marca o andamento de cada serviço. O pedido fica pronto quando os quatro concluem.

| Serviço         | O que acontece                                                                                                                                                                                                                                                                                                                                                          |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Equipe          | **Consultora:** anonimizada. O nome vira "Consultora anonimizada"; código MK, telefone, e-mail, observações e o vínculo com a conta ficam vazios. **Reativação:** observações, próxima ação e respostas ficam vazias; o motivo do encerramento vira texto fixo. **Potencial:** apagado com os contatos. O potencial que virou consultora é anonimizado (exceção abaixo) |
| Execução        | **Tarefas e compromissos ligados à pessoa:** título fixo; descrição, local e resultado vazios. **Cliente:** a ficha é anonimizada (nome fixo; contatos, opções e canal vazios). **Consentimentos de ofertas:** apagados. **Vendas e recebimentos:** ficam, apontando para a ficha anonimizada; eles só guardam o `cliente_id`                                           |
| Desenvolvimento | Observações e objetivos dos registros de curso e dos planos individuais, inclusive os de cada etapa, ficam vazios. Status e datas ficam. Metas e marcos são da unidade e não têm dado da pessoa                                                                                                                                                                         |
| Identidade      | A conta, as sessões, as credenciais e os convites, como no passo 1. O registro de acesso fica em `registro_de_acesso`                                                                                                                                                                                                                                                   |
| Todos           | Histórico de alterações sem o conteúdo copiado. Nome de autor da conta removida (`usuario_nome` e os `*_por_nome`) trocado por "Conta removida", com o ID mantido. Dead letters com os IDs apagadas                                                                                                                                                                     |

Sempre que um registro é anonimizado, o código MK sai junto: ele liga o registro ao cadastro oficial.

**Exceção ao ADR 0029: o potencial que virou consultora é anonimizado, não apagado.** Apagar a linha mudaria os
inícios do mês em aberto, que são contados a partir dos potenciais convertidos. Saem o nome, os contatos, as
observações e as respostas dos contatos; ficam as datas, as etapas e o vínculo com a consultora.

### Lista de unidades da manutenção (atualização de 15/12/2026)

A manutenção percorre as unidades uma a uma, sob o RLS e sem BYPASSRLS (ADR 0029). Sem unidade definida na
transação, porém, o RLS não mostra nenhuma linha, e a manutenção não tem de onde tirar a lista. O ADR 0029 previa a
lista "vinda da identidade", mas a identidade só aceita chamadas do gateway. Decisão do responsável pelo projeto:

- **A lista sai do banco de cada serviço.** A função `manutencao.unidades_com_dados()` devolve só os IDs das
  unidades com dados nas tabelas que a retenção percorre (`UNION` das colunas `unidade_id`). Ela é
  `SECURITY DEFINER`, com `search_path` fixo.
- **O dono da função é o papel `<serviço>_lista_unidades`:**
  - não tem login e tem BYPASSRLS;
  - só tem SELECT na coluna `unidade_id` dessas tabelas (GRANT por coluna);
  - nasce na infraestrutura, porque só superusuário concede BYPASSRLS. A migração confere que ele existe, sem
    login e com BYPASSRLS, e cria a função em nome dele (`SET ROLE`).
  - O migrador é membro dele, mas sem herdar os privilégios (`INHERIT FALSE`).
- **Só o `<serviço>_manutencao` executa a função** (`REVOKE EXECUTE ... FROM PUBLIC`). Ele continua sem
  BYPASSRLS. Para cada unidade, define o contexto com o mesmo `naUnidade` da aplicação e roda a retenção sob o RLS.

**Por quê:**

- **Sem rede e sem segredo novo.** O comando não depende de a identidade estar no ar. Não ganha uma chave para
  chamá-la, e nenhuma rota nova fica exposta.
- **O BYPASSRLS fica preso numa função de uma linha.** Ela só devolve IDs, que não são dado pessoal, e o papel que
  ignora o RLS não faz login nem lê outra coluna.
- **A lista é a que importa para a retenção:** as unidades que têm dados naquele serviço. Uma unidade sem dados
  não tem o que reter.

**Alternativas recusadas:**

- **Rota interna na identidade com um segredo da manutenção:** mais um segredo e uma dependência de rede no comando.
- **Tabela de unidades conhecidas em cada serviço, preenchida pela aplicação:** uma gravação a mais por transação e
  uma cópia que pode divergir.
- **Ler só as pendências de anonimização:** não serve à retenção por prazo do ADR 0029, que olha todas as unidades.

**Risco:** um PostgreSQL gerenciado pode não deixar criar papel com BYPASSRLS. A escolha da plataforma precisa
conferir isso ([papéis do banco](../dados/papeis-do-banco.md)).

### Consumo dos pedidos de eliminação (atualização de 15/12/2026)

O passo 2 da eliminação apaga dados de verdade depois, na manutenção. Por isso o consumidor de
`titular.eliminacao_pedida` ([arquitetura/eventos.md](../arquitetura/eventos.md#consumo)):

- **Só aceita o pedido publicado pela identidade.** Confere o `user-id` da mensagem, que o RabbitMQ só aceita igual ao
  login de quem publica, e a `origem` do envelope. Sem isso, qualquer serviço com permissão de publicar na troca
  conseguiria apagar dados dos outros. O usuário da identidade no RabbitMQ tem de se chamar `identidade`.
- **Anota uma pendência por pedido.** A tabela `anonimizacao_pendente` tem o `pedido_id` único, além do registro de
  "já processado" por mensagem: a mesma mensagem entregue de novo, ou o pedido publicado outra vez, não vira outra
  pendência. Ela só guarda IDs, e a aplicação só tem INSERT nela.
- **Não perde o pedido se o banco cair.** Com o banco fora do ar, devolve a mensagem à fila depois de 5 s e para de
  consumir até ele voltar. Os outros erros (pedido fora do contrato, restrição violada) vão para a fila de mortos do
  serviço, e o pedido fica sem o andamento daquele serviço até alguém agir.

**Alternativa recusada:** permissões de tópico do RabbitMQ, que limitariam as routing keys que cada usuário publica.
Dependem de configuração do broker em cada ambiente, que o código não confere. O `user-id` é conferido no próprio
consumidor e está nos testes. As duas coisas podem conviver depois.

**Fila de mortos (atualização de 17/12/2026).** Um pedido recusado pelo consumidor fica na fila de mortos do
serviço (`<serviço>.eventos.dlq`), no RabbitMQ, fora dos bancos: a eliminação não o alcança. Decisão do responsável
pelo projeto: aceitar, porque a mensagem só tem IDs, e limitar o tempo. A policy `filas-de-mortos-30-dias` do
`infra/rabbitmq/definicoes.json` descarta a mensagem depois de 30 dias, o mesmo prazo da rotação dos backups (ADR
0029). Policy, e não o argumento `x-message-ttl` da fila, porque o RabbitMQ recusa redeclarar uma fila existente com
outro argumento, e a policy muda sem recriar a fila. Em produção, a mesma policy ([deploy](../guias/deploy.md#rabbitmq)).

### Eliminação na manutenção (atualização de 18/12/2026)

O passo 5 da ordem dos PRs foi dividido em três:

- **5a, identidade:** o pedido, a eliminação imediata da conta, o registro de acesso e a exportação da identidade.
- **5b, manutenção nos três serviços:** a eliminação, o histórico, "Conta removida", as dead letters, o registro de
  exclusões e o evento de conclusão. São três PRs: 5b-1 (núcleo e equipe), 5b-2 (execução e desenvolvimento) e 5b-3
  (o consumidor de `titular.eliminacao_concluida` na identidade).
- **5c:** a tela, a lista de pedidos atendidos e o teste de ponta a ponta. São dois PRs: 5c-1 (o ponta a ponta) e
  5c-2 (as telas da web).

**Ponta a ponta da eliminação (atualização de 18/12/2026).** O teste em `testes/ponta-a-ponta` cria uma consultora
com conta, potencial, cliente, venda, tarefa, compromisso, curso, trilha e plano, cada um com marcas únicas (nome,
código MK, telefone e e-mail). Registra o pedido de eliminação pela API, roda a manutenção dos três serviços (as
mesmas tarefas de produção, com os papéis de manutenção e o registro imutável) até o pedido ficar "pronto" e então
procura as marcas, como superusuário, em todas as tabelas de todos os bancos, com a linha inteira como texto: o
JSON do histórico, da caixa de saída e das dead letters entra na busca. Uma tabela nova que guarde a marca e não
seja eliminada faz o teste falhar sem que ninguém precise lembrar dela. O teste confere ainda que a venda continua
lá e que a lista de pedidos atendidos tem "aceito" e "concluído", sem as marcas. Para isso, a equipe, a execução e o
desenvolvimento exportam `./banco/esquema` e `./manutencao/reter`, só lidos pelo teste.

A tarefa comum fica em `@central/nucleo/banco` (`tarefaDeEliminacaoDeTitular`); cada serviço só escreve as regras da
tabela "O que acontece". Para cada pendência, na ordem de chegada e numa só transação por unidade, ela:

1. aplica as regras do serviço (anonimiza ou apaga);
2. limpa o histórico desses registros. A limpeza vem depois das regras: o gatilho de auditoria roda com o papel de
   quem altera e copia a linha anterior também na alteração da própria manutenção;
3. troca o nome de autor da conta removida por "Conta removida" no histórico, com o ID mantido: na coluna
   `usuario_nome` e, dentro da cópia de outros registros, nas chaves `<x>_por_nome` cujo `<x>_por` é a conta;
4. apaga as dead letters que citam os IDs;
5. grava o registro de exclusões;
6. grava `titular.eliminacao_concluida` na caixa de saída e apaga a pendência.

**Histórico: o valor é decidido por gatilho, não pelo GRANT.** A manutenção tem `UPDATE` só em `usuario_nome`,
`dados_anteriores` e `dados_novos` do `registro_auditoria`. O gatilho `registro_auditoria_so_limpeza` (BEFORE UPDATE,
por linha) recusa qualquer outro valor: `usuario_nome` só vira "Conta removida", `dados_anteriores` e `dados_novos`
só viram NULL, e nenhuma outra coluna muda. Ele vale para qualquer papel, até para o dono do banco. A verificação de
partida recusa o papel que pode alterar o histórico sem o gatilho ligado. Os testes conferem que a manutenção não
grava outro nome nem outro conteúdo.

Na execução, o gatilho aceita um valor a mais na cópia: a mesma cópia com chaves `<x>_por_nome` trocadas por "Conta
removida" (função `so_troca_nome_de_conta`). Nenhuma outra chave muda, nenhuma entra e nenhuma sai. É o que preserva o
histórico de vendas e recebimentos de outras clientes registrados pela conta removida. Na equipe e no desenvolvimento,
as tabelas auditadas não guardam nome de autor, e o gatilho só aceita NULL.

- _Alternativa recusada:_ o GRANT aberto nas três colunas, sem gatilho. A manutenção poderia gravar qualquer texto
  num histórico que deveria ser só de acréscimo.
- _Alternativa recusada:_ uma função SECURITY DEFINER que faz a limpeza. Seria mais um dono com poder de alterar o
  histórico, e o GRANT por coluna com o gatilho já basta.

**Registro de exclusões: gravado antes do commit, numa chave fixa.** A chave é
`exclusoes/<dia da chegada>/<momento da chegada>-<protocolo>-<serviço>.json` (`RegistroImutavel.gravarUmaVez`). Se a
transação cai depois da gravação, a próxima rodada grava de novo na mesma chave. O S3 recusa com 412
(`If-None-Match: *`), e a tarefa trata a recusa como repetição e segue. Gravar depois do commit poderia perder o
registro numa queda entre os dois passos. Gravar antes deixa, no pior caso, um objeto de uma eliminação que ainda não
aconteceu, e ela acontece na rodada seguinte. Por isso o protocolo vai no evento `titular.eliminacao_pedida` e na
pendência.

**Usuário S3 da manutenção:** um por serviço (`<serviço>-manutencao`), criado pelo `infra/registro/preparar.sh`.
Ele só grava em `exclusoes/` e lê a configuração de bloqueio do bucket. Não lê objetos, não lista e não apaga. A
manutenção confere o bloqueio antes de rodar.

**Evento de conclusão pela caixa de saída do serviço.** A manutenção grava em `nest_outbox.messages` com a mesma
biblioteca do serviço, e o relay do serviço no ar publica. Assim a manutenção não precisa de credencial do RabbitMQ.

**Equipe:** o acompanhamento de reativação encerrado exige o motivo do encerramento. O motivo vira o texto fixo
"Removido a pedido da titular" em vez de ficar vazio. O gatilho que torna imutável o acompanhamento finalizado abre
uma única exceção: o papel `equipe_manutencao`, limpando só esses textos.

**Execução:** as tarefas e os compromissos da consultora ficam com o título fixo ("Tarefa anonimizada", "Compromisso
anonimizado") e sem descrição, resultado e local. A ficha da cliente que pede a eliminação vira "Cliente anonimizada",
sem contato, tipo de pele, necessidades e interesses; os consentimentos dela são apagados, e as vendas ficam, porque
são registro da unidade. Nas tabelas, o nome de autor da conta removida (`registrado_por_nome`, `criado_por_nome`,
`cancelada_por_nome`, `removido_por_nome`) vira "Conta removida". A manutenção tem `UPDATE` só nessas colunas e
nas anonimizadas.

**Desenvolvimento:** as observações dos registros de curso e do plano individual, o objetivo do plano e as observações
de cada etapa ficam vazios. O resto (cursos concluídos, datas, etapas) fica: é o acompanhamento da unidade. O `UPDATE`
em `etapas` vale para a coluna inteira, porque o PostgreSQL não dá GRANT por chave de JSON; a regra só esvazia
`observacoes`, e o teste confere que as outras chaves e a ordem ficam.

**Exceção: o texto dos consentimentos não muda.** O `texto` de `consentimento_de_ofertas` (execução) pode trazer o
nome da consultora. Ele fica como está quando a consultora pede a eliminação: é a prova do que a cliente aceitou. O
`registrado_por_nome` do consentimento vira "Conta removida" como nos outros registros. A
pergunta foi para o advogado ([pendências](../requisitos/pendencias.md#perguntas-para-o-advogado)).

**Fora do 5b:** o `nome_da_consultora` de `configuracao_de_clientes` é texto livre e não é achado pelos IDs. Vai
virar uma referência ao ID, com o nome montado na exibição ([pendências](../requisitos/pendencias.md)).

### Registro do pedido e lista de pedidos atendidos (atualização de 18/12/2026)

Decisão do responsável pelo projeto, no registro do pedido (`POST /api/titulares/identidade/pedidos`):

- **O protocolo é do servidor:** o dia no fuso da unidade e 6 caracteres sorteados pelo gerador criptográfico. Se
  coincidir com um existente, sorteia de novo.
- **Duas entradas por pedido que elimina** na lista de pedidos atendidos:
  - **"aceito"**, gravada dentro da transação do pedido, como a última coisa antes do commit, com a chave fixa
    `<protocolo>-aceito` (a gravação repetida cai na mesma chave e não vira outra entrada). Se o registro imutável
    não responde, a transação desfaz tudo: nem pedido, nem eliminação da conta, nem evento. A resposta é 503 com
    `Retry-After`;
  - **"concluído"**, quando os quatro serviços concluírem a eliminação
    ([andamento](#andamento-e-conclusão-atualização-de-18122026)).
- **A restauração refaz a eliminação de todo pedido "aceito"**, tenha ou não o "concluído". Se o commit falhar
  depois da gravação, a entrada "aceito" fica sem pedido no banco, e a restauração elimina os dados dessa pessoa
  também. É o que a diretora pediu, e ela registra o pedido de novo.
- **A conta precisa ser desta unidade** (422 `CONTA_INVALIDA`): a conta de outra unidade é de outro controlador.
- **A diretora não elimina a própria conta** por um pedido de titular (422 `CONTA_PROPRIA`): ficaria sem acesso no
  meio do pedido, e a unidade, sem quem responda por ela. O pedido de acesso dela é aceito.
- **A conta e os vínculos dela ficam travados** (`FOR UPDATE`) até o fim da transação: um convite aceito ao mesmo
  tempo não escapa da conferência de "só desta unidade".

### Exportação da identidade e resposta (atualização de 18/12/2026)

- **A conta só entra na exportação se for membro desta unidade.** A identidade usa só o `contaId`. Sem senha cifrada
  nem token de sessão: não são dado a entregar e serviriam para entrar na conta.
- **As sessões de uma conta que também é de outra unidade:** só as que estão nesta (`active_organization_id`). As da
  outra unidade são de outro controlador. Uma conta só desta unidade leva todas.
- **A web acha a conta pelo cadastro da consultora** (`usuarioId` da exportação da equipe) quando a diretora não a
  escolhe, e só com uma consultora achada.
- **"Registrar resposta" só no pedido pronto.** O de eliminação fica pronto quando os quatro serviços concluírem;
  antes disso, a resposta diria que os dados saíram quando ainda não saíram. O dia vai do dia do pedido até hoje, no
  fuso da unidade.

### Andamento e conclusão (atualização de 18/12/2026)

Entrou no 5b-3, com o consumidor de `titular.eliminacao_concluida` na identidade. A restauração está em
[Backups](#backups).

- **Uma linha por serviço** em `andamento_do_pedido` (identidade), com a data e as contagens, sem dado da pessoa. A
  aplicação só lê e insere: a conclusão de um serviço não muda depois. Uma conclusão repetida (a manutenção rodou de
  novo, a mensagem chegou duas vezes) não muda a primeira.
- **A parte da identidade termina com o pedido**, na mesma transação que apaga a conta. As contagens são as linhas
  apagadas: a conta (ou o vínculo com a unidade) e os convites. Um pedido sem conta conclui com zero.
- **Quem conclui é a origem do envelope**, e o consumidor só aceita a mensagem cujo usuário do RabbitMQ é esse mesmo
  serviço, um dos três que eliminam na manutenção. Um serviço não conclui pelo outro, e a identidade não conclui por
  eles. Para isso, o tratador do núcleo passou a aceitar uma lista de publicadores.
- **Com os quatro serviços, o pedido fica pronto**, e a entrada "concluído" vai para a lista de pedidos atendidos
  dentro da transação, como a "aceito": chave fixa `<protocolo>-concluido`, no momento do pedido. Ela traz a data e
  as contagens de cada serviço. O pedido fica travado (`FOR UPDATE`) durante a conclusão: duas conclusões ao mesmo
  tempo não deixam de ver uma à outra.
- **Registro imutável fora do ar: a mensagem volta à fila**, como com o banco fora do ar. A transação desfaz o
  andamento e o "pronto", e a nova tentativa grava na mesma chave. A recusa do registro (403, 412) e o pedido de outra
  unidade, que não existe ou que não elimina vão para a fila de mortos.

### Registro de acesso

- A tabela `registro_de_acesso` (identidade) guarda o ID da conta, o IP e os horários de cada sessão (início, última
  atividade e fim). Fica pelo menos 6 meses depois do fim da sessão (Marco Civil, art. 15) e depois sai pela rotina
  de retenção.
- **A rotina (atualização de 18/12/2026):** a identidade ganhou o papel `identidade_manutencao` e o comando
  `reter.js`, no molde dos outros serviços. Ele apaga o registro com `fim` mais antigo que 6 meses, unidade a unidade
  e sob o RLS; o papel lê só `unidade_id` e `fim`. Não grava no registro de exclusões: o prazo é a regra, e a rotina
  apaga de novo o que um backup restaurado trouxer.
- O registro fica ligado só ao ID da conta, sem nome e sem e-mail. Se isso basta para atender a uma ordem judicial
  é uma pergunta para o advogado ([pendências](../requisitos/pendencias.md#lgpd)).

### Prazo e resposta

- A confirmação de que há dados vai na hora, com um texto pronto na tela.
- A declaração completa é gerada na hora. O prazo de 15 dias cobre só a confirmação de identidade e o envio.
- O pedido mostra o prazo e entra no painel quando faltam 3 dias. "Registrar resposta" grava a data do envio.
- A resposta segue um modelo na tela, com as datas do que fica por obrigação legal:
  - registro de acesso: 6 meses depois do fim de cada sessão, só se a pessoa tinha login;
  - logs da aplicação: 6 meses, sem dado pessoal;
  - registro de incidentes: 5 anos, só com categorias e quantidades;
  - registro do pedido: 5 anos, só com o protocolo, os IDs e as datas;
  - backups: até 30 dias;
  - vendas: sem identificação.

### Backups

- O dado apagado sai dos backups pela rotação de 30 dias.
- Antes de um serviço restaurado voltar ao gateway, a restauração refaz as eliminações da lista de pedidos atendidos
  com data posterior à do backup. Depois, aplica o registro de exclusões e roda a rotina.
- Se o banco restaurado for o da identidade, a lista também recria os pedidos que voltaram com o backup antigo
  ([deploy](../guias/deploy.md#backup-e-restauração)).

**O comando (atualização de 18/12/2026, decisão do responsável):** `manutencao:restaurar` na identidade, com a data
do backup (`--desde`), o papel da aplicação e a credencial S3 da aplicação, a única que lê a lista. Para cada entrada
"aceito" a partir da data do backup, menos um dia de margem, numa transação na unidade do pedido:

1. se o pedido sumiu com o backup, recria-o com o mesmo ID, protocolo, tipo, pessoa e data, em andamento;
2. se a conta ainda é desta unidade, elimina-a como no registro do pedido e anota o andamento da identidade;
3. publica de novo `titular.eliminacao_pedida`, com um ID de evento novo. Cada serviço anota a pendência, e a
   manutenção dele elimina e conclui de novo. O "pronto" e o "concluído" voltam pelo caminho do andamento.

- **Um comando só, na identidade, em vez de um por serviço:** só a credencial da aplicação da identidade lê a lista,
  e o resto já existe (consumidor, pendência, manutenção, andamento). A identidade precisa estar no ar, mesmo fora do
  gateway, para o relay publicar.
- **Quem registrou o pedido recriado:** a entrada "aceito" não guarda. Fica o ID nulo
  (`00000000-0000-0000-0000-000000000000`), que marca o pedido recriado pela restauração.
- **Limite conhecido, a data da resposta:** a lista não a guarda. Se a identidade voltar a antes da resposta, o pedido
  volta a ficar pronto, e a diretora registra a resposta de novo.
- **O evento vai para os três serviços**, inclusive os que não foram restaurados (a troca não escolhe um). Esses
  refazem uma eliminação já feita: os dados não mudam, e o registro de exclusões e o andamento reconhecem a repetição.
- **Rodar de novo não faz mal:** o pedido existente não é recriado, a conta já saiu, e o andamento repetido não muda.
- **O registro de exclusões ainda não precisa ser reaplicado:** hoje toda exclusão vem de um pedido de titular, que
  este comando refaz. Reaplicá-lo será preciso com a retenção por prazo (ADR 0029).

### Armazenamento só de acréscimo: S3 com Object Lock (atualização de 17/12/2026)

A lista de pedidos atendidos e o registro de exclusões (ADR 0029) ficam num bucket S3 com **Object Lock em modo
compliance**.

- **Por quê:** o armazenamento precisa sobreviver à restauração dos bancos, que é justamente quando ele é lido. Fora
  dos bancos e sem permissão de alterar ou apagar, um backup antigo não leva junto o que foi eliminado depois dele. Em
  modo compliance, nem a conta raiz do provedor apaga ou encurta a retenção de um objeto gravado.
- **Porta e adaptador:** a porta `RegistroImutavel` (`@central/nucleo/registro-imutavel`) grava, lista a partir de
  uma data e confere o bloqueio. O adaptador `RegistroImutavelS3` fala S3 assinado (SigV4) com `node:crypto`, sem o
  SDK da AWS: são cinco operações, e o SDK traria mais de cem pacotes ao lockfile.
- **Cada registro é um objeto novo**, com `If-None-Match: *` (nunca sobrescreve). A chave é
  `<coleção>/<dia>/<momento>-<uuid>.json`. O conteúdo tem só protocolo, IDs da pessoa, tipo e datas; nunca nome ou
  contato.
- **Retenção, por objeto:** 5 anos na lista de pedidos atendidos; 30 dias no registro de exclusões (ADR 0029).
- **O bucket nasce com versionamento e bloqueio** (o bloqueio só liga na criação), por um passo de preparação com
  credencial de administração. A aplicação só grava, lê e lista. O serviço que grava confere o bloqueio na partida e
  não sobe sem ele, como na verificação de segurança do banco.
- **Desenvolvimento, testes e demonstração:** um servidor S3 local com Object Lock (MinIO) no compose e no
  Testcontainers, preparado pelo mesmo script (`infra/registro/preparar.sh`): bucket com bloqueio, retenção padrão
  em compliance de 30 dias e um usuário da aplicação que grava, lê e lista, mas não apaga. Os testes conferem essa
  política e que a identidade não sobe sem o bloqueio. Em produção, o equivalente no provedor
  ([deploy](../guias/deploy.md#registro-imutável)). Desde outubro de 2025 o MinIO não publica mais imagem da edição comunitária (`minio/minio` e
  `quay.io/minio/minio` recusam o pull), e o projeto está só em manutenção. A imagem usada é a da Chainguard
  (`cgr.dev/chainguard/minio`), compilada do código do MinIO e fixada por digest com 7+ dias. A Chainguard só
  mantém a etiqueta `latest` aberta: para atualizar, escolha um digest antigo na lista do registro (as etiquetas
  `sha256-*.sig`) e confira a data. Só fora de produção: em produção é o S3 do provedor. Desde 19/12/2026 o Dependabot
  ignora essa imagem (propunha o digest do dia), e o digest fica só no `docker-compose.yml`, de onde os testes o leem
  ([dependências](../seguranca/dependencias.md#imagem-do-minio)).
- **Se o provedor não tiver Object Lock:** um PostgreSQL em instância separada da dos serviços, com backup próprio, em
  que a aplicação só tem `INSERT` (sem `UPDATE`, `DELETE` nem `TRUNCATE`) e a limpeza depois da retenção roda com outro
  papel. É mais fraco: quem administra a instância consegue apagar.

## Alternativas consideradas

- **Guardar o nome da titular no pedido para provar o atendimento:** guardaria justamente o dado que ela pediu para
  apagar. O protocolo na resposta prova o atendimento sem isso.
- **Registrar o pedido em cada serviço:** não haveria um lugar com o prazo e o andamento do pedido inteiro.
- **Um serviço novo de privacidade:** seria mais um banco e mais um processo numa máquina de 7,8 GB. A identidade já é
  dona das contas e da lista de unidades. (A manutenção acabou tirando a lista de cada serviço: veja a atualização de
  15/12/2026.)
- **Gerar a exportação no servidor e guardá-la para download:** criaria mais uma cópia dos dados pessoais.
- **O consumidor anonimizar com o papel da aplicação:** a aplicação ganharia UPDATE no histórico. Recusada pelo mesmo
  motivo do ADR 0029.
- **Apagar o potencial que virou consultora:** mudaria os inícios do mês em aberto.
- **Manter a conta só bloqueada até o fim dos 6 meses:** guardaria nome e e-mail sem necessidade. Copiar o registro de
  acesso permite apagar a conta na hora.
- **Restaurar o backup e depender só do registro de exclusões de 30 dias:** se o banco da identidade voltasse a um
  backup anterior ao pedido, o pedido sumiria junto. A lista de pedidos atendidos fora do backup cobre esse caso.
- **Guardar a lista de pedidos atendidos numa tabela do banco da identidade:** voltaria ao estado antigo junto com o
  backup restaurado, que é quando ela é lida.
- **Arquivo num volume do servidor:** quem tem acesso ao servidor apaga ou edita; o bloqueio do S3 em modo compliance
  não tem quem ignore.

## Consequências

- **Ordem dos PRs:**
  1. este ADR e os contratos (permissão `titular`, eventos `titular.*`, schemas do pedido e da exportação);
  2. a exportação, em duas partes:
     - a API nos três serviços de domínio, com a leitura do histórico em `@central/nucleo/banco`
       (`montarSecaoExportada`);
     - a tela da web e a tabela fixa da declaração.

     A exportação da identidade (conta e registro de acesso) vai para o passo 5. Ela precisa de uma rota protegida
     na identidade, que nasce com os pedidos, e a tabela `registro_de_acesso` também nasce lá;

  3. o papel de manutenção, o comando `reter.js` e a verificação de partida dele (ADR 0029);
  4. o consumidor de eventos no núcleo e a tabela `anonimizacao_pendente`;
  5. o pedido na identidade, a eliminação de ponta a ponta, o registro de acesso, o registro de exclusões e a tela,
     em três partes (5a, 5b e 5c: [eliminação na manutenção](#eliminação-na-manutenção-atualização-de-18122026)).
     O 5a, na identidade, também em partes: o registro do pedido com a eliminação da conta e a entrada "aceito"; a
     resposta e a exportação da conta; o papel de manutenção e a retenção do registro de acesso; a restauração. O
     andamento dos serviços e a entrada "concluído" foram para o 5b-3.
     O teste de ponta a ponta prova que, depois da eliminação, não sobra nome, código MK, telefone nem e-mail nas
     tabelas, no histórico nem nas dead letters;
  6. a documentação: `lgpd.md`, guia da diretora e pendências.
- **Gateway:** prefixos novos em `/api/titulares/` (pedidos e identidade na identidade; um por serviço para a
  exportação).
- **Infraestrutura:** uma fila e um usuário do RabbitMQ por serviço consumidor, com leitura só da própria fila. O
  armazenamento só de acréscimo fica num volume próprio no ambiente local; em produção, depende da plataforma.
- **Durante até 15 minutos** depois do pedido, os dados nos outros serviços ainda existem. O login, porém, já foi
  bloqueado na hora.
- **Risco aceito:** um texto livre sem vínculo com a pessoa que cita o nome dela (por exemplo, uma tarefa da unidade)
  não é achado pelos IDs. O guia orienta a diretora a buscar o nome nas tarefas e na agenda antes de responder.
