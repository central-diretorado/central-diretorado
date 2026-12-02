# Serviço: execução

Código: `servicos/execucao`. Porta padrão: 3336. Banco: `central_execucao`. Área do PDF: **execução diária**
(tarefas; em seguida, agenda, passo a passo e clientes e vendas).

Só atende requisições com **token de contexto** válido; cada rota exige uma permissão
(`@ExigePermissao`). Ainda **não usa a mensageria**: nenhum outro serviço precisa reagir às tarefas, e o
painel lê o resumo na hora ([ADR 0021](../adr/0021-referencias-entre-servicos-por-id.md)).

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

- Importar as **77 tarefas históricas** da Central atual (depende do acesso e da exportação; pendências).
- Vínculo com **cliente**, quando o módulo de clientes existir.
- Tarefas no app (Expo).

## Histórico de alterações

Mesmo mecanismo da equipe ([servicos/equipe.md](equipe.md#histórico-de-alterações)): o gatilho
`registrar_auditoria` grava cada INSERT/UPDATE/DELETE da tabela `tarefa` em `registro_auditoria`, na mesma
transação, com quem alterou (vindo do token). A aplicação só insere e lê o histórico, nunca altera nem apaga.
Ainda não há rota para ler o histórico de uma tarefa; ela entra quando a tela precisar.

## Variáveis de ambiente

Ver [guias/configuracao.md](../guias/configuracao.md#execução).
