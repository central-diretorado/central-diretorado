# 0035 — Passo a passo: roteiros cujas etapas viram tarefas

- Situação: Aceita
- Data: 2026-12-26

## Contexto

A tela 06 do PDF ("Passo a passo") pedia uma rotina diária com mínimos de vendas em três grupos, que o diretor nunca
definiu ([pendências](../requisitos/pendencias.md)). O relatório de 19/12/2026 redefiniu a tela (item 8, "Passo a
passo: roteiros guiados"): um módulo de roteiros com checklist, responsável, prazo e progresso por pessoa,
reaproveitando as tarefas e as trilhas. A nota técnica do relatório diz: "Roteiro = modelo de etapas; ao aplicar numa
pessoa, instancia checklist ligado a tarefas e trilhas que já existem (sem módulo paralelo). Progresso = etapas
concluídas ÷ total, por pessoa e agregado para o diretor."

O exemplo do relatório tem quatro roteiros (nova consultora nos primeiros 7 dias, reativação, potencial até o início
e fechamento do mês), com etapas feitas pelo diretor, pela consultora ou pelos dois, e prazos "hoje" e "dia N".

Em 26/12/2026, o responsável pelo projeto aprovou seguir o relatório de 19/12 e fixou as regras: a responsável da
tarefa é quem a etapa diz que faz, também a consultora sem login; nas etapas "as duas", a consultora responde e a
diretora acompanha; uma aplicação ativa por roteiro e por pessoa; cancelar cancela as etapas em aberto, com motivo de
lista fechada; prazos em dias corridos a partir do início, no fuso America/Sao_Paulo; e o roteiro aplicado a um
potencial continua com a pessoa depois da conversão. A tarefa não representava nem a consultora sem login como
responsável nem uma acompanhante; ele aprovou dois campos novos na tarefa.

## Decisão

- **Passo a passo no serviço de execução**, junto das tarefas, rota `/api/roteiros` no gateway (as aplicações ficam
  em `/api/roteiros/aplicacoes`). Tabelas `roteiro` e `aplicacao_de_roteiro`.
- **Roteiro é o modelo**: nome, descrição e as etapas (título, quem faz e prazo em dias), numa lista JSON na própria
  linha, com ID fixo por etapa e trava da linha a cada mudança, como as trilhas
  ([ADR 0028](0028-trilhas-com-plano-copiado-da-padrao.md)).
- **Aplicar cria uma tarefa por etapa**, na mesma transação da aplicação, sem checklist paralelo: a etapa aplicada É
  a tarefa, com prazo, prioridade, responsável, conclusão, reabertura e histórico das tarefas. A tarefa ganha a
  aplicação e a posição da etapa (FK composta e posição única na aplicação), que não mudam depois de criadas
  (`UPDATE` por coluna na migração). As aplicações já feitas não mudam quando o roteiro muda.
- **Dois campos novos na tarefa**: `responsavel_consultora_id` (a consultora, do serviço de equipe, como responsável;
  nunca junto com `responsavel_id`) e `acompanhante_id` (pessoa com acesso que segue a tarefa). Os dois só pelo ID
  ([ADR 0021](0021-referencias-entre-servicos-por-id.md)). A responsável segue a etapa: diretora → quem aplica;
  consultora → a consultora do vínculo; as duas → a consultora, com quem aplica como acompanhante. A diretora marca
  pela consultora, e o gatilho de auditoria grava quem marcou.
- **Roteiro com etapa da consultora só se aplica a uma consultora** (422). Ao potencial e à unidade, só roteiros com
  todas as etapas da diretora: o potencial não tem conta nem é consultora ainda.
- **Uma aplicação ativa por roteiro e por pessoa**: índice único parcial em `estado = 'ativa'`, com o vínculo vazio (a
  unidade) contado como um valor. O estado da aplicação (ativa, concluída ou cancelada) é coluna, atualizada na mesma
  transação que conclui ou reabre uma etapa; é ele que o índice usa.
- **O andamento vem das etapas**: concluir a última em aberto conclui a aplicação; reabrir uma etapa a põe de volta
  em andamento. A etapa não é cancelada sozinha nem muda de vínculo (409): cancelar é do passo a passo inteiro, com
  motivo de lista fechada, e cancela só as etapas em aberto. O cancelado não volta: as etapas dele não reabrem.
- **Ordem das travas**: toda operação numa etapa trava a aplicação antes da tarefa, a mesma ordem do cancelamento.
  Assim, concluir uma etapa e cancelar o passo a passo ao mesmo tempo acontecem um depois do outro, sem impasse.
- **Progresso contado das tarefas** a cada leitura (total, concluídas e vencidas), sem coluna que possa divergir.
- **Prazos** com `somarDias` e `hojeNoFuso` do contrato: "dia N" é o início mais N dias corridos; sem início, vale
  hoje no fuso da unidade.
- **Permissões** `roteiro:ler`, `roteiro:criar`, `roteiro:editar` e `roteiro:aplicar`, para a diretora e a
  administradora. Aplicar pede também `tarefa:criar`, cancelar pede `tarefa:editar` e abrir uma aplicação pede
  `tarefa:ler`, porque mexem nas tarefas. A consultora fica sem acesso até o acesso individual.
- **Titulares**: a exportação da execução traz as tarefas de que a consultora é a responsável e as aplicações ligadas
  à pessoa; a eliminação anonimiza também as tarefas de que ela é a responsável. A aplicação não tem texto livre e
  fica: é o acompanhamento da unidade ([ADR 0032](0032-pedidos-de-titulares.md)).
- **Limites**: 30 roteiros por unidade (arquivados inclusive), 30 etapas por roteiro, prazo até o dia 365 e 200
  aplicações por consulta. Nada é apagado: o roteiro é arquivado.
- **Nada pronto no código**: a diretora cadastra os roteiros. Os quatro exemplos do relatório entram só nos dados da
  demonstração.

## Alternativas consideradas

- **Checklist próprio na aplicação** (etapas numa lista JSON da aplicação, como no plano individual): mais simples
  de gravar, mas é o "módulo paralelo" que o relatório recusa. A etapa não apareceria na lista de tarefas, no "Só as
  minhas", nas vencidas do painel nem no perfil da consultora, e o progresso e os prazos teriam outra regra.
- **Consultora como responsável sem campo novo** (a consultora no vínculo e o `responsavel_id` vazio): não dá para
  distinguir "a etapa é da consultora" de "sem responsável", e a etapa "as duas" não teria onde guardar a diretora.
- **Uma tabela de participantes da tarefa** (várias pessoas por tarefa, com papel): mais geral, mas muda as consultas
  da lista, do filtro e da exportação por um caso de uso que hoje tem duas pessoas no máximo.
- **Estado da aplicação calculado das tarefas** (sem coluna): não haveria como garantir no banco uma aplicação ativa
  por pessoa, porque o índice único precisa de uma coluna.
- **Ligar a etapa a uma etapa de trilha agora**: o relatório fala em reaproveitar as trilhas, mas os exemplos dele
  são tarefas com responsável e prazo, e a trilha fica no serviço de desenvolvimento. Ligar os dois exigiria evento
  ou chamada entre serviços. Fica para quando a diretora pedir um caso concreto.

## Consequências

- A tarefa tem duas formas de responsável. As telas e a exportação montam o nome pelo serviço dono (identidade ou
  equipe); o filtro "Só as minhas" continua só para a pessoa com acesso.
- A consultora com etapas não as vê nem marca: a diretora marca por ela até o acesso individual
  ([pendências](../requisitos/pendencias.md)).
- O potencial que vira consultora continua com o passo a passo no vínculo do potencial, como as outras tarefas dele.
  Aplicar o roteiro de nova consultora depois da conversão é outra aplicação.
- O texto do assunto "tarefas" da declaração completa mudou e vai à leitura do advogado com os outros
  ([pendências](../requisitos/pendencias.md)).
- A tela da web (lista com o progresso, cadastro, checklist e "Aplicar roteiro" nas fichas) e os exemplos da
  demonstração vêm no PR seguinte. O item "três grupos de vendas" fica a confirmar com o diretor.
