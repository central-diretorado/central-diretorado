# Serviço: execução

Código: `servicos/execucao`. Porta padrão: 3336. Banco: `central_execucao`. Área do PDF: **execução diária**
(tarefas, agenda e a ficha das clientes; em seguida, vendas e passo a passo).

Só atende requisições com **token de contexto** válido; cada rota exige uma permissão
(`@ExigePermissao`). Ainda **não usa a mensageria**: nenhum outro serviço precisa reagir às tarefas, aos
compromissos nem às clientes, e o painel lê o resumo na hora ([ADR 0021](../adr/0021-referencias-entre-servicos-por-id.md)).

## Tarefas

Tela 07 do PDF: "central de prioridades com controle de conclusão e histórico".

### Regras

- **Campos do PDF**: título, descrição, prioridade (alta, média, baixa), responsável, prazo e vínculo.
- **Estados do PDF**: pendente, em andamento, em espera, concluída e cancelada. Os três primeiros são os
  **abertos**: é o que aparece por padrão na lista e o que pode vencer.
- **Responsável** é uma pessoa com acesso à unidade (conta da identidade). Sem informar, ao criar, é quem
  criou (a pessoa do token); dá para deixar sem responsável. O filtro "Só as minhas" usa a pessoa do token.
- **Vínculo** opcional com uma consultora ou um potencial. A tarefa aparece no perfil dela.
- Responsável e vínculo ficam guardados **só pelo ID**, sem chave estrangeira: os dados são de outros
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

Tela 05 do PDF ("Clientes e vendas"), primeira parte: a ficha da cliente. As vendas, com catálogo e recebimentos,
e depois o pós-venda 2+2+2, a reposição e as indicações vêm em seguida. Decisão: [ADR 0030](../adr/0030-clientes-da-unidade-com-consentimento-de-ofertas.md).
LGPD: [seguranca/lgpd.md](../seguranca/lgpd.md).

### Regras

- **A cliente é da unidade.** Só a diretora e a administradora acessam.
- **Ficha sem texto livre e sem dado de saúde** (LGPD, D5). Os campos são nome, telefone e e-mail, mais as
  opções fechadas abaixo. Nenhuma opção soa como condição de saúde, como alergia, acne, rosácea, dermatite,
  melasma, pele sensível, gestação, amamentação, medicamento ou tratamento dermatológico. As listas estão **a
  confirmar por escrito com a diretora** ([pendências](../requisitos/pendencias.md#lgpd)).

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
    nunca traz o texto. O modelo está a confirmar por escrito com a diretora e ganha um link para o aviso de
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
- **Busca** por parte do nome, do e-mail ou do telefone (no telefone, só os dígitos contam). Lista em ordem de nome.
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

- **Vendas**, catálogo de produtos e recebimentos (próximo PR), e depois o pós-venda 2+2+2, a reposição e as
  indicações.
- A rotina que anonimiza a cliente depois de 24 meses sem compra ([ADR 0029](../adr/0029-retencao-por-anonimizacao.md)),
  junto com a exportação e a eliminação a pedido.
- Vínculo de tarefa e compromisso com a cliente.
- Clientes no app (Expo) e para a consultora, quando o acesso individual for decidido.

## Histórico de alterações

Mesmo mecanismo da equipe ([servicos/equipe.md](equipe.md#histórico-de-alterações)): o gatilho
`registrar_auditoria` grava cada INSERT/UPDATE/DELETE das tabelas `tarefa`, `compromisso`, `cliente` e
`configuracao_de_clientes` em `registro_auditoria`, na mesma transação, com quem alterou (vindo do token). O
consentimento de ofertas não precisa do gatilho: a própria tabela é o histórico, só de acréscimo. A aplicação só insere e lê o
histórico, nunca altera nem apaga. Ainda não há rota para ler o histórico de uma tarefa ou de um compromisso; ela
entra quando a tela precisar.

## Variáveis de ambiente

Ver [guias/configuracao.md](../guias/configuracao.md#execução).
