# Serviço: execução

Código: `servicos/execucao`. Porta padrão: 3336. Banco: `central_execucao`. Área do PDF: **execução diária**
(tarefas, agenda, a ficha das clientes, as vendas e o passo a passo; em seguida, o pós-venda).

Só atende requisições com **token de contexto** válido; cada rota exige uma permissão
(`@ExigePermissao`). Não publica eventos: nenhum outro serviço precisa reagir às tarefas, aos compromissos, às
clientes, às vendas nem ao passo a passo, e o painel lê os resumos na hora ([ADR 0021](../adr/0021-referencias-entre-servicos-por-id.md)).
Consome da fila `execucao.eventos` os pedidos de eliminação da identidade e só anota a pendência em
`anonimizacao_pendente` ([ADR 0032](../adr/0032-pedidos-de-titulares.md);
[arquitetura/eventos.md](../arquitetura/eventos.md#consumo)).

## Tarefas

Tela 07 do PDF: "central de prioridades com controle de conclusão e histórico".

### Regras

- **Campos do PDF**: título, descrição, prioridade (alta, média, baixa), responsável, prazo e vínculo.
- **Estados do PDF**: pendente, em andamento, em espera, concluída e cancelada. Os três primeiros são os
  **abertos**: é o que aparece por padrão na lista e o que pode vencer.
- **Responsável** é uma pessoa com acesso à unidade (conta da identidade) **ou uma consultora**, mesmo sem login,
  nunca as duas. Sem informar, ao criar, é quem criou (a pessoa do token); dá para deixar sem responsável. Informar
  uma responsável tira a outra. O filtro "Só as minhas" usa a pessoa do token. A consultora como responsável veio
  com o [passo a passo](#passo-a-passo): a etapa da consultora é dela, e a diretora marca por ela enquanto a
  consultora não tem acesso; o histórico de alterações guarda quem marcou
  ([ADR 0035](../adr/0035-passo-a-passo-com-etapas-que-viram-tarefas.md)).
- **Acompanhante** (opcional): uma pessoa com acesso que segue a tarefa sem ser a responsável. No passo a passo, é a
  diretora nas etapas "as duas".
- **Vínculo** opcional com uma consultora ou um potencial. A tarefa aparece no perfil dela.
- Responsável, acompanhante e vínculo ficam guardados **só pelo ID**, sem chave estrangeira: os dados são de outros
  serviços. O nome é montado na tela, perguntando ao serviço dono com a sessão de quem está vendo. Um ID de
  outra unidade não ganha nome nem revela nada ([ADR 0021](../adr/0021-referencias-entre-servicos-por-id.md)).
- **Concluir** ("marcar tarefa, registrar resultado e data") tem rota própria: resultado opcional e dia da
  conclusão (sem dia, vale hoje; no futuro, recusado com `DATA_NO_FUTURO`). A concluída **sai das pendentes**
  e continua no filtro "Concluída".
- **Cancelar** é mudar o estado para cancelada (com confirmação na tela). Ninguém apaga tarefa: a aplicação
  nem tem permissão de DELETE nessa tabela.
- **Concluída ou cancelada é somente leitura** (409 `TAREFA_ENCERRADA`). Para mudar, **reabra**: volta para
  pendente e limpa resultado e dia; o histórico de alterações guarda os anteriores.
- **Vencida**: prazo antes de hoje com a tarefa aberta. A lista padrão é ordenada pelo prazo (vencidas no
  topo, sem prazo no fim) e, no mesmo prazo, pela prioridade.
- **Ordem pelo cabeçalho**: título, prazo e prioridade, nos dois sentidos. A prioridade segue alta, média e baixa:
  no crescente, a alta vem primeiro. Sem prazo fica no fim nos dois sentidos ([lista e ordenação](../api/referencia.md#listas-paginação-e-ordenação)).
- **Hoje e mês no fuso da unidade**, calculados no próprio banco (mesma regra dos potenciais).
- **Resumo**: abertas, vencidas (o indicador "tarefas vencidas" do painel), que vencem hoje, concluídas no mês
  e quantidade por estado. O painel lê o resumo a cada visita: concluir uma tarefa já muda o painel.
- **Alterações simultâneas** na mesma tarefa vão uma de cada vez (a linha fica bloqueada na transação). Duas
  conclusões ao mesmo tempo: uma vence e a outra recebe 409.
- O banco também garante a coerência: "concluída" se e somente se houver dia de conclusão; resultado só em
  concluída; vínculo sempre com tipo e ID juntos.

### Permissões

| Ação                                | Permissão       | Diretora | Administrador | Consultora |
| ----------------------------------- | --------------- | :------: | :-----------: | :--------: |
| Listar, buscar, resumo, abrir       | `tarefa:ler`    |    ✓     |       ✓       |     —      |
| Criar                               | `tarefa:criar`  |    ✓     |       ✓       |     —      |
| Editar, concluir, cancelar, reabrir | `tarefa:editar` |    ✓     |       ✓       |     —      |

A consultora ainda não tem tarefas próprias: o escopo do acesso individual depende da definição dos papéis
([pendências](../requisitos/pendencias.md)).

Rotas: [api/referencia.md](../api/referencia.md#tarefas).

### O que falta

- Importar as **51 tarefas** da Central atual. A diretora gera o arquivo, com histórico e prioridade
  ([pendências](../requisitos/pendencias.md)).
- Vínculo com **cliente**: o módulo de clientes já existe, mas o vínculo ainda não aceita o tipo cliente.
- Tarefas no app (Expo).

## Agenda

Tela 08 do PDF: "dia/semana/mês; tipos (entrevista de início, apresentação, treinamento, retorno, reunião); vínculo
com consultora/potencial/cliente". Critério de aceite: "abrir uma consultora mostra seus eventos".

### Regras

- **Compromisso** é o nome do item da agenda. O PDF fala em "eventos", mas evento aqui já é a mensagem entre
  serviços ([arquitetura/eventos.md](../arquitetura/eventos.md)).
- **Campos**: título, tipo, dia, início e término, local, descrição, responsável e vínculo.
- **Tipos do PDF**: entrevista de início, apresentação, treinamento, retorno e reunião.
- **Dia e hora do relógio da unidade**, sem fuso no valor ([ADR 0024](../adr/0024-dia-e-hora-no-relogio-da-unidade.md)):
  - a API recebe e devolve `"AAAA-MM-DD"` e `"HH:MM"`, e o que foi digitado é o que aparece;
  - datas de 2000 a 2099 (pega o ano digitado errado).
- **Horário**:
  - sem início, o compromisso vale para o dia e aparece antes dos que têm horário;
  - o término é opcional, só existe com início e precisa ser depois dele, no mesmo dia;
  - na edição, início e término vão sempre juntos. Mandar só um deles poderia deixar o término antes de um início
    já guardado.
- **Responsável e vínculo**, como nas tarefas:
  - o responsável padrão é quem cria, e dá para deixar sem;
  - o vínculo é opcional, com uma consultora ou um potencial;
  - os dois são guardados só pelo ID ([ADR 0021](../adr/0021-referencias-entre-servicos-por-id.md)).
- **Estados**: agendado e cancelado.
  - **Cancelar** é mudar o estado para cancelado (com confirmação na tela). Ninguém apaga compromisso: a
    aplicação nem tem permissão de DELETE nessa tabela.
  - **Cancelado é somente leitura** (409 `COMPROMISSO_CANCELADO`). Para mudar, **reative**: volta para agendado
    com os mesmos dados. Reativar o que já está agendado não muda nada.
- **Listagem**:
  - período com os dois dias incluídos (`de` e `ate`);
  - por padrão, só os agendados, do mais cedo para o mais tarde. Dentro do dia, os sem horário vêm primeiro;
  - `ordem=decrescente` dá o histórico, do mais recente para trás;
  - filtros por tipo, responsável ("só os meus") e vínculo.
- **Alterações simultâneas** no mesmo compromisso vão uma de cada vez (a linha fica bloqueada na transação). Dois
  cancelamentos ao mesmo tempo: um vence e o outro recebe 409.
- O banco também garante a coerência: horário (término só com início e depois dele), tipo, estado, vínculo
  completo e tamanho dos textos.

### Telas

- **Agenda** (`/agenda`):
  - visões de dia, semana (padrão, de domingo a sábado) e mês, abrindo em hoje no fuso da unidade;
  - navegação, visões e filtros são links e formulário GET, que funcionam sem JavaScript;
  - a visão busca até 5 páginas de 100 compromissos (`TAMANHO_MAXIMO_DE_PAGINA` continua 100, por ser limite
    contra abuso). Com mais que isso no período, a tela avisa e sugere a visão de dia ou os filtros.
- **Perfil da consultora e do potencial**: seção "Agenda" com os próximos compromissos dela (de hoje em diante)
  e o link para todos, inclusive os passados e os cancelados (`/agenda?vinculo=tipo:id`).
- **Compromisso** (`/agenda/:id`): edição enquanto agendado; cancelar e reativar.

### Permissões

| Ação                       | Permissão            | Diretora | Administrador | Consultora |
| -------------------------- | -------------------- | :------: | :-----------: | :--------: |
| Listar, abrir              | `compromisso:ler`    |    ✓     |       ✓       |     —      |
| Criar                      | `compromisso:criar`  |    ✓     |       ✓       |     —      |
| Editar, cancelar, reativar | `compromisso:editar` |    ✓     |       ✓       |     —      |

A consultora ainda não tem agenda própria: como nas tarefas, depende da definição do acesso individual
([pendências](../requisitos/pendencias.md)).

Rotas: [api/referencia.md](../api/referencia.md#agenda).

### O que falta

- **Lembretes** e **integração com calendário** (Google, Outlook). O PDF pede a integração "opcional e
  autorizada"; os dois dependem da escolha do provedor de e-mail e do consentimento ([pendências](../requisitos/pendencias.md)).
- Vínculo com **cliente**: o módulo de clientes já existe, mas o vínculo ainda não aceita o tipo cliente.
- Agenda no app (Expo).
- Compromisso de vários dias (hoje, um por dia: [ADR 0024](../adr/0024-dia-e-hora-no-relogio-da-unidade.md)).

## Clientes

Tela 05 do PDF ("Clientes e vendas"), primeira parte: a ficha da cliente. As vendas estão em [Vendas](#vendas); o
pós-venda 2+2+2, a reposição e as indicações vêm em seguida. Decisão: [ADR 0030](../adr/0030-clientes-da-unidade-com-consentimento-de-ofertas.md).
LGPD: [seguranca/lgpd.md](../seguranca/lgpd.md).

### Regras

- **A cliente é da unidade.** Só a diretora e a administradora acessam.
- **Ficha sem texto livre e sem dado de saúde** (LGPD, D5). Os campos são nome, telefone e e-mail, mais as
  opções fechadas abaixo. Nenhuma opção soa como condição de saúde, como alergia, acne, rosácea, dermatite,
  melasma, pele sensível, gestação, amamentação, medicamento ou tratamento dermatológico. As listas foram
  aprovadas em 10/12/2026 por quem dirige a unidade. Mudar uma opção é trocar a constante em
  `packages/contratos/src/clientes.ts` e criar uma migração nova para o CHECK do banco (as fichas já gravadas com a
  opção antiga precisam de uma regra de conversão na mesma migração).

  | Campo                 | Escolha | Opções                                                                                                                             |
  | --------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------- |
  | Tipo de pele          | Uma     | Seca, Normal, Mista, Oleosa                                                                                                        |
  | Necessidades da pele  | Várias  | Hidratação, Oleosidade, Cravos e poros, Manchas, Linhas finas e firmeza, Luminosidade, Proteção solar no dia a dia, Área dos olhos |
  | Produtos de interesse | Várias  | Cuidados com a pele, Maquiagem, Fragrâncias, Corpo e banho, Linha masculina, Kits e presentes                                      |
  | Canal preferido       | Uma     | WhatsApp, Ligação, E-mail, Presencial                                                                                              |

- **Canal preferido** é como falar com a cliente no atendimento e no pós-venda. **Não autoriza ofertas.**
- **18 anos ou mais**: o cadastro exige a confirmação. O servidor grava quando e quem confirmou (do token), sem
  data de nascimento. A edição não aceita o campo.
- **Consentimento de ofertas** (ofertas, promoções, lançamentos e listas de transmissão), num bloco à parte da
  ficha:
  - cada concessão e cada revogação é um registro novo, com a data e o canal informados, o texto aceito (só na
    concessão) e quando e por quem foi registrado. Ninguém altera nem apaga um registro: a aplicação só tem
    `SELECT` e `INSERT` nessa tabela. É a prova da base legal (art. 8º, § 2º) e não depende de log;
  - a situação atual é o registro mais recente. Sem registro, a cliente **não** aceita;
  - o **texto** é um modelo fixo, que o servidor preenche com o nome cadastrado nas configurações de clientes da
    unidade: "Aceito receber de {nome da consultora}, minha consultora de beleza independente, ofertas, promoções e
    lançamentos por WhatsApp, ligação ou e-mail. Posso cancelar quando quiser, é só avisar." O corpo da requisição
    nunca traz o texto. O modelo foi aprovado em 10/12/2026 e ganha um link para o aviso de
    privacidade quando o aviso existir;
  - sem o nome configurado, a concessão é recusada (409 `NOME_DA_CONSULTORA_NAO_CONFIGURADO`). Mudar o nome não
    altera os textos já aceitos;
  - a data nunca fica no futuro (422 `DATA_NO_FUTURO`) nem antes do último registro (422
    `DATA_ANTERIOR_AO_ULTIMO_REGISTRO`). Registrar a situação que já vale é recusado (409
    `CONSENTIMENTO_SEM_MUDANCA`);
  - hoje a cliente não troca de consultora. Se um dia puder trocar, o consentimento volta a "não", porque foi dado
    a outra pessoa.
- **Arquivar**: a ficha sai da lista padrão e fica somente leitura (409 `CLIENTE_ARQUIVADA`) até ser desarquivada.
  Arquivar o que já está arquivado não muda nada. A revogação do consentimento vale mesmo com a ficha arquivada; a
  concessão, não. Ninguém apaga uma ficha: a aplicação não tem `DELETE`.
- **Busca** por parte do nome, do e-mail ou do telefone (no telefone, só os dígitos contam). Lista em ordem de nome; o
  cabeçalho da tabela inverte a ordem ([lista e ordenação](../api/referencia.md#listas-paginação-e-ordenação)).
- **Alterações simultâneas** na mesma ficha vão uma de cada vez (a linha fica bloqueada na transação). Dois
  registros iguais de consentimento ao mesmo tempo: um vence e o outro recebe 409.
- O banco também garante as opções das listas (CHECK), o formato do telefone, a confirmação de idade (`NOT NULL`),
  o texto só na concessão e a cliente da mesma unidade do registro (FK composta).

### Telas

- **Clientes** (`/clientes`): lista com busca e situação (ativas, arquivadas, todas), com a coluna "Ofertas"
  (aceita ou não).
- **Nova cliente** (`/clientes/nova`): a ficha e a confirmação de 18 anos ou mais (a mesma caixa dos potenciais).
- **Ficha** (`/clientes/:id`):
  - a situação do consentimento e o histórico, com quem registrou cada mudança;
  - para registrar o "sim", a tela mostra o texto com o botão **Copiar texto**, para a consultora enviar pelo
    WhatsApp antes de marcar;
  - edição dos dados, arquivar e desarquivar.
- **Configurações de clientes** (`/clientes/configuracao`): o nome que entra no texto, com a prévia do texto.

### Permissões

| Ação                                                     | Permissão            | Diretora | Administrador | Consultora |
| -------------------------------------------------------- | -------------------- | :------: | :-----------: | :--------: |
| Listar, abrir, ver o histórico do consentimento          | `cliente:ler`        |    ✓     |       ✓       |     —      |
| Cadastrar                                                | `cliente:criar`      |    ✓     |       ✓       |     —      |
| Editar, arquivar, desarquivar, registrar o consentimento | `cliente:editar`     |    ✓     |       ✓       |     —      |
| Definir o nome do texto do consentimento                 | `cliente:configurar` |    ✓     |       ✓       |     —      |

Rotas: [api/referencia.md](../api/referencia.md#clientes).

### O que falta

- O pós-venda 2+2+2, a reposição e as indicações (próximo PR).
- A rotina que anonimiza a cliente depois de 24 meses sem compra ([ADR 0029](../adr/0029-retencao-por-anonimizacao.md)),
  junto com a exportação e a eliminação a pedido.
- Vínculo de tarefa e compromisso com a cliente.
- Clientes no app (Expo) e para a consultora, quando o acesso individual for decidido.

## Vendas

Tela 05 do PDF ("Clientes e vendas"), segunda parte: o catálogo de produtos, as vendas, os recebimentos e os
indicadores do mês. Critério de aceite: "venda atualiza indicadores sem confundir receita com pontos". Decisão:
[ADR 0031](../adr/0031-vendas-com-catalogo-e-recebimentos.md). LGPD: [seguranca/lgpd.md](../seguranca/lgpd.md#clientes).

### Regras

- **Catálogo da unidade**: nome (único na unidade, sem diferenciar maiúsculas: 409 `PRODUTO_DUPLICADO`), preço de
  venda e custo opcional. Arquivar tira o produto das vendas novas; o arquivado fica somente leitura (409
  `PRODUTO_ARQUIVADO`). Ninguém apaga um produto.
- **Venda**: a cliente, o dia da compra e de 1 a 50 itens. Cada item tem o produto, a quantidade (1 a 999), o preço e o
  custo de cada unidade. O preço e o custo vêm do catálogo e podem ser mudados só nesta venda; o nome do produto é
  copiado. Mudar o catálogo não muda as vendas já registradas.
  - O dia da compra nunca fica no futuro (422 `DATA_NO_FUTURO`). É dele que o pós-venda 2+2+2 vai contar.
  - Cliente de outra unidade: 404 `CLIENTE_NAO_ENCONTRADA`. Cliente arquivada: 409 `CLIENTE_ARQUIVADA`.
  - Produto inexistente ou arquivado: 422 `PRODUTO_INDISPONIVEL`, apontando o item.
  - A entrega não é registrada (fora deste PR).
- **Valores em centavos inteiros**, até R$ 1.000.000,00 cada. A tela mostra e lê em reais ("49,90").
- **Total, recebido, falta receber e situação** (a receber, recebida, cancelada) são calculados na leitura, nunca
  gravados. O lucro bruto é o total menos o custo, e fica sem cálculo se algum item não tem custo.
- **Venda não se edita.** Para corrigir, cancele com o motivo e use **Registrar de novo**: a venda nova vem
  preenchida e guarda qual substituiu (`substituiVendaId`); a cancelada mostra qual a substituiu.
  - Só substitui uma venda cancelada (409 `VENDA_NAO_CANCELADA`), da unidade (422
    `VENDA_SUBSTITUIDA_NAO_ENCONTRADA`), e uma vez só (409 `VENDA_JA_SUBSTITUIDA`).
- **Recebimentos**: o pagamento pode vir em partes. Cada um tem o dia (nunca no futuro) e o valor.
  - Acima do que falta: 422 `VALOR_ACIMA_DO_SALDO`, com quanto falta. Venda já recebida: 409 `VENDA_JA_RECEBIDA`.
    Venda cancelada: 409 `VENDA_CANCELADA`.
  - O registro trava a venda: dois pagamentos ao mesmo tempo não passam do total (um recebe 409).
  - O recebimento lançado por engano é **removido**: continua no histórico, com quando e por quem, mas deixa de
    contar. Remover de novo não muda nada.
- **Cancelamento**, com o motivo: erro de lançamento, devolução ou desistência.
  - Com dinheiro recebido e **erro de lançamento**: 409 `VENDA_COM_RECEBIMENTOS`. Remova antes os recebimentos.
  - Com dinheiro recebido e **devolução** ou **desistência**: o serviço grava um **estorno** do valor recebido, no dia
    em que o dinheiro voltou para a cliente. O dia é obrigatório (422 `DATA_DO_ESTORNO_OBRIGATORIA`), nunca no futuro
    e nunca antes do último recebimento (422 `ESTORNO_ANTES_DO_RECEBIMENTO`).
  - Cancelar de novo: 409 `VENDA_JA_CANCELADA`. A cancelada não volta.
- **Indicadores do mês** (`GET /api/vendas/resumo?mes=`), lidos na hora, sem evento. As vendas canceladas ficam
  fora de todos:
  - vendido, número de vendas e clientes atendidas, pelo dia da compra;
  - custo conhecido, itens sem custo e lucro bruto;
  - recebido no mês, pelo dia do pagamento, de vendas de qualquer mês;
  - a receber hoje, de todos os meses.

  São valores em reais, **não pontos**: os pontos oficiais ficam nas [Metas](desenvolvimento.md#metas).

- O banco também garante: valores e quantidades dentro dos limites, o cancelamento completo (quando, motivo da lista,
  quem), que só o recebimento é removido, que uma venda não substitui a si mesma e que cada cancelada é substituída uma
  vez só. A aplicação tem `UPDATE` só nas colunas do cancelamento (`venda`) e da remoção (`movimento_da_venda`), e
  nenhum nos itens.
- **Ordem das listas**: vendas pela data, a mais recente primeiro; o cabeçalho da tabela inverte. Produtos pelo nome,
  sem diferença de maiúsculas; o cabeçalho também ordena pelo preço ([lista e ordenação](../api/referencia.md#listas-paginação-e-ordenação)).

### Telas

- **Vendas** (`/vendas`): os indicadores do mês, com navegação entre meses, e a lista com período (o mês ou todos)
  e situação. Links para o catálogo e para as clientes.
- **Ficha da cliente** (`/clientes/:id`): a seção **Compras**, com as 10 mais recentes, e o botão **Nova venda**.
- **Nova venda** (`/vendas/nova?cliente=`): o dia da compra e os itens, com o total enquanto se digita. Com
  `&substitui=`, é o "Registrar de novo" de uma venda cancelada, já preenchido.
- **Venda** (`/vendas/:id`): itens, valores, recebimentos e estornos; registrar e remover recebimento; cancelar com
  o motivo; o link para a venda que substituiu ou foi substituída.
- **Catálogo** (`/vendas/produtos` e `/vendas/produtos/:id`): cadastrar, editar, arquivar e desarquivar.
- **Painel**: "Vendas do mês (R$)" e "A receber (R$)", separados de "Pontos do mês".

### Permissões

| Ação                                            | Permissão        | Diretora | Administrador | Consultora |
| ----------------------------------------------- | ---------------- | :------: | :-----------: | :--------: |
| Ver o catálogo                                  | `produto:ler`    |    ✓     |       ✓       |     —      |
| Cadastrar produto                               | `produto:criar`  |    ✓     |       ✓       |     —      |
| Editar, arquivar, desarquivar produto           | `produto:editar` |    ✓     |       ✓       |     —      |
| Listar e abrir vendas, ver os indicadores       | `venda:ler`      |    ✓     |       ✓       |     —      |
| Registrar venda (e registrar de novo)           | `venda:criar`    |    ✓     |       ✓       |     —      |
| Registrar e remover recebimento, cancelar venda | `venda:editar`   |    ✓     |       ✓       |     —      |

Se a consultora um dia cadastrar clientes, ela também registra as vendas dessas clientes, sempre restrita às
próprias clientes.

Rotas: [api/referencia.md](../api/referencia.md#vendas).

### O que falta

- O pós-venda 2+2+2, a reposição e as indicações (próximo PR). As mensagens de pós-venda não levam ofertas para quem
  não deu o consentimento.
- Vendas e recebimentos na eliminação a pedido da titular ([ADR 0029](../adr/0029-retencao-por-anonimizacao.md)).
  Na exportação, já entram ([Titulares](#titulares)).
- A entrega, se a unidade precisar dela.

## Passo a passo

Tela 06, como a define o relatório de 19/12/2026 (item 8, "roteiros guiados"): checklist com responsável, prazo e
progresso por pessoa, reaproveitando as tarefas, sem módulo paralelo
([ADR 0035](../adr/0035-passo-a-passo-com-etapas-que-viram-tarefas.md)). A tela da web vem no próximo PR.

### Regras

- **Roteiro** é o modelo: nome, descrição e as etapas, em ordem. Cada etapa tem título, **quem faz** (diretora,
  consultora ou as duas) e **prazo**: "hoje" (dia 0) ou "dia N", em dias corridos a partir do início. Nada vem
  pronto: a diretora cadastra os roteiros. Os quatro exemplos do relatório (nova consultora nos primeiros 7 dias,
  reativação, potencial até o início e fechamento do mês) entram só nos dados da demonstração.
- **As etapas ficam numa lista JSON na própria linha do roteiro**, com ID fixo por etapa, como nas trilhas
  ([ADR 0028](../adr/0028-trilhas-com-plano-copiado-da-padrao.md)): cada mudança trava o roteiro e regrava a lista
  inteira. Mudar o roteiro não muda as aplicações já feitas.
- **Aplicar** o roteiro a uma consultora, a um potencial ou à unidade (sem pessoa, como no fechamento do mês) cria a
  aplicação e **uma tarefa por etapa**, na mesma transação, todas com o vínculo da aplicação. Sem data de início,
  vale hoje no fuso da unidade (America/Sao_Paulo); o prazo de cada tarefa é o início mais os dias da etapa.
- **A responsável da tarefa é quem a etapa diz que faz**:
  - diretora: quem aplica (a pessoa do token);
  - consultora: a consultora do vínculo, mesmo sem login. A diretora marca por ela, e o histórico de alterações
    guarda quem marcou;
  - as duas: a consultora é a responsável, e quem aplica fica como acompanhante.
- Roteiro com etapa da consultora ou das duas **só se aplica a uma consultora** (422 `ROTEIRO_EXIGE_CONSULTORA`). Ao
  potencial e à unidade, só roteiros com todas as etapas da diretora.
- **Uma aplicação ativa por roteiro e por pessoa** (índice único parcial; para a unidade, uma por roteiro). Aplicar
  de novo só depois de concluir ou cancelar a anterior (409 `APLICACAO_EM_ANDAMENTO`).
- **As etapas andam como tarefas**, pelas mesmas rotas: concluir, reabrir, mudar o prazo, a prioridade ou a
  responsável. Concluir a última etapa em aberto **conclui** o passo a passo; reabrir uma etapa o põe de volta em
  andamento, menos se a pessoa já tiver outro em andamento do mesmo roteiro (409 `APLICACAO_EM_ANDAMENTO`). A etapa
  não é cancelada sozinha nem muda de vínculo (409 `ETAPA_DO_ROTEIRO`): quem decide é o
  cancelamento do passo a passo.
- **Cancelar** o passo a passo pede um motivo de lista fechada (aplicado por engano, não se aplica mais, trocado por
  outro roteiro). As etapas em aberto são canceladas; as concluídas ficam. O cancelado não volta: a etapa dele não
  reabre (409 `APLICACAO_CANCELADA`); para recomeçar, aplique o roteiro de novo.
- **Progresso** é etapas concluídas ÷ total, contado das próprias tarefas a cada leitura, com as vencidas. A lista
  das aplicações dá o progresso por pessoa; somar as da unidade dá o agregado para a diretora.
- **Potencial que vira consultora**: a aplicação e as etapas continuam ligadas ao potencial, como as outras tarefas
  dele. A conversão não mexe na execução ([ADR 0021](../adr/0021-referencias-entre-servicos-por-id.md)).
- **Concorrência**: quem mexe numa etapa trava primeiro a aplicação e depois a tarefa, na mesma ordem do
  cancelamento. Concluir uma etapa enquanto outra pessoa cancela o passo a passo acontece uma operação depois da
  outra, sem impasse no banco. Duas aplicações ao mesmo tempo para a mesma pessoa: uma vence e a outra recebe 409.
- **Nada é apagado**: o roteiro é arquivado; arquivado não se aplica nem se edita, e as aplicações já feitas
  continuam. A aplicação concluída ou cancelada fica como registro.
- **Limites** que deixam as listas com tamanho conhecido, sem paginação: 30 roteiros por unidade (arquivados
  inclusive), 30 etapas por roteiro, prazo até o dia 365 e 200 aplicações por consulta.

### Permissões

| Ação                                   | Permissão                           | Diretora | Administrador | Consultora |
| -------------------------------------- | ----------------------------------- | :------: | :-----------: | :--------: |
| Listar e abrir roteiros e aplicações   | `roteiro:ler` (e `tarefa:ler`)      |    ✓     |       ✓       |     —      |
| Cadastrar roteiro                      | `roteiro:criar`                     |    ✓     |       ✓       |     —      |
| Editar, arquivar, desarquivar e etapas | `roteiro:editar`                    |    ✓     |       ✓       |     —      |
| Aplicar                                | `roteiro:aplicar` e `tarefa:criar`  |    ✓     |       ✓       |     —      |
| Cancelar uma aplicação                 | `roteiro:aplicar` e `tarefa:editar` |    ✓     |       ✓       |     —      |

Abrir uma aplicação também pede `tarefa:ler`, porque traz as tarefas. A consultora fica sem acesso até o acesso
individual ([pendências](../requisitos/pendencias.md)).

Rotas: [api/referencia.md](../api/referencia.md#passo-a-passo).

### O que falta

- As telas da web: a lista dos roteiros com o progresso, o cadastro, o checklist de uma aplicação e "Aplicar roteiro"
  nas fichas de consultora e de potencial (próximo PR), com os roteiros de exemplo nos dados da demonstração.
- A consultora marcar as próprias etapas, quando houver o acesso individual.
- Ligar uma etapa a uma etapa de trilha ([desenvolvimento](desenvolvimento.md#trilhas-individuais)), se a diretora
  pedir: hoje a etapa vira só tarefa.

## Histórico de alterações

Mesmo mecanismo da equipe ([servicos/equipe.md](equipe.md#histórico-de-alterações)): o gatilho
`registrar_auditoria` grava cada INSERT/UPDATE/DELETE das tabelas `tarefa`, `compromisso`, `cliente`,
`configuracao_de_clientes`, `produto`, `venda`, `movimento_da_venda`, `roteiro` e `aplicacao_de_roteiro` em
`registro_auditoria`, na mesma transação,
com quem alterou (vindo do token). O consentimento de ofertas e os itens da venda não precisam do gatilho: a
aplicação só insere e lê essas tabelas. A aplicação só insere e lê o
histórico, nunca altera nem apaga. Ainda não há rota para ler o histórico de uma tarefa ou de um compromisso; ela
entra quando a tela precisar.

## Titulares

`GET /api/titulares/execucao/dados` exporta os dados de uma pessoa, só para a diretora
([ADR 0032](../adr/0032-pedidos-de-titulares.md), [API](../api/referencia.md#titulares)):

- as tarefas e os compromissos ligados à consultora ou ao potencial (pelo vínculo), as tarefas de que a consultora é
  a responsável e os passo a passo aplicados a ela (seção `tarefas`, com as aplicações e as etapas);
- a ficha da cliente;
- todos os registros de consentimento de ofertas, concessões e revogações, em ordem;
- as compras da cliente (seção `vendas`), inclusive as canceladas, com os itens e os recebimentos e estornos,
  inclusive os removidos. O item vai sem o custo unitário: é quanto a consultora pagou pelo produto, segredo
  comercial dela e não dado da cliente (LGPD, art. 19, II). Os campos do item saem de uma lista fechada no
  `titulares.repository.ts`: campo novo só entra se for acrescentado lá.

A tarefa ou o compromisso sem vínculo não é achado, mesmo que o texto cite a pessoa. O guia da diretora vai orientar
a busca pelo nome antes da resposta. Cada registro vem com o histórico de alterações completo (o item da venda não
muda e não tem histórico). A rota só lê.

## Variáveis de ambiente

Ver [guias/configuracao.md](../guias/configuracao.md#execução).
