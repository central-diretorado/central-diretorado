# Serviço: execução

Código: `servicos/execucao`. Porta padrão: 3336. Banco: `central_execucao`. Área do PDF: **execução diária**
(tarefas e agenda; em seguida, passo a passo e clientes e vendas).

Só atende requisições com **token de contexto** válido; cada rota exige uma permissão
(`@ExigePermissao`). Ainda **não usa a mensageria**: nenhum outro serviço precisa reagir às tarefas nem aos
compromissos, e o painel lê o resumo na hora ([ADR 0021](../adr/0021-referencias-entre-servicos-por-id.md)).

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
- Vínculo com **cliente**, quando o módulo de clientes existir.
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
- Vínculo com **cliente**, quando o módulo de clientes existir.
- Agenda no app (Expo).
- Compromisso de vários dias (hoje, um por dia: [ADR 0024](../adr/0024-dia-e-hora-no-relogio-da-unidade.md)).

## Histórico de alterações

Mesmo mecanismo da equipe ([servicos/equipe.md](equipe.md#histórico-de-alterações)): o gatilho
`registrar_auditoria` grava cada INSERT/UPDATE/DELETE das tabelas `tarefa` e `compromisso` em
`registro_auditoria`, na mesma transação, com quem alterou (vindo do token). A aplicação só insere e lê o
histórico, nunca altera nem apaga. Ainda não há rota para ler o histórico de uma tarefa ou de um compromisso; ela
entra quando a tela precisar.

## Variáveis de ambiente

Ver [guias/configuracao.md](../guias/configuracao.md#execução).
