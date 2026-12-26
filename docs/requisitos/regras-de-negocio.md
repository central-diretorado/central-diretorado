# Regras de negócio

Implementadas (com teste) e previstas. Regras que cruzam serviços indicam o evento que as liga
(consistência eventual, [ADR 0005](../adr/0005-microsservicos.md)).

## Implementadas

| Regra                                                                                                             | Serviço             | Onde                                                             |
| ----------------------------------------------------------------------------------------------------------------- | ------------------- | ---------------------------------------------------------------- |
| Cada consultora tem ID interno único e estável                                                                    | equipe              | `consultora.id` (UUID v7)                                        |
| Código MK é único dentro da unidade                                                                               | equipe              | índice único `(unidade_id, codigo_mk)`                           |
| Alterar nome não apaga o histórico                                                                                | equipe              | gatilho `registrar_auditoria`                                    |
| Consultora é arquivada, nunca apagada pela aplicação                                                              | equipe              | sem `DELETE` para `equipe_app`                                   |
| Iniciadora é da mesma unidade e não é a própria consultora                                                        | equipe              | FK composta + check                                              |
| Status oficial vazio = "A confirmar"                                                                              | equipe / web        | `status_oficial` nulo                                            |
| Só quem foi convidado cria conta                                                                                  | identidade          | cadastro por convite                                             |
| Unidade é criada pela administração do sistema                                                                    | identidade          | script `cli:criar-unidade`                                       |
| Diretora e administradora alteram os dados da unidade e o papel das pessoas; papel de diretora só a diretora mexe | identidade          | Better Auth + `papeis.e2e-spec.ts`                               |
| A unidade nunca fica sem diretora                                                                                 | identidade          | Better Auth + `papeis.e2e-spec.ts`                               |
| Quem é removido da unidade perde o acesso imediatamente                                                           | identidade          | troca de token relê o vínculo                                    |
| Início confirmado entra no cadastro de consultoras, sem repetir o cadastro                                        | equipe              | conversão de potencial (uma transação)                           |
| Potencial convertido não muda mais; uma consultora = no máximo um potencial                                       | equipe              | CHECK + índice único                                             |
| Contatos do funil não são reescritos                                                                              | equipe              | `interacao_potencial` somente acréscimo                          |
| Potencial só é cadastrado com a confirmação de 18 anos ou mais, sem data de nascimento                            | equipe              | `maioridadeConfirmada` no contrato + CHECK                       |
| Tarefa concluída sai das pendentes e fica no histórico                                                            | execução            | filtro "abertas" + estado `concluida`                            |
| Concluir registra resultado e data (sem data, hoje; nunca no futuro)                                              | execução            | `POST /api/tarefas/{id}/conclusao`                               |
| Tarefa concluída ou cancelada só muda depois de reaberta                                                          | execução            | 409 `TAREFA_ENCERRADA` + CHECKs                                  |
| Tarefa é cancelada, nunca apagada pela aplicação                                                                  | execução            | sem `DELETE` para `execucao_app`                                 |
| Tarefa concluída atualiza o painel                                                                                | execução/web        | painel lê `/api/tarefas/resumo`                                  |
| Abrir uma consultora (ou um potencial) mostra seus compromissos                                                   | execução/web        | seção "Agenda" do perfil (`vinculoTipo` + `vinculoId`)           |
| Compromisso fica no dia e na hora do relógio da unidade, mesmo que a regra do fuso mude                           | execução            | `date` + `time` sem fuso (ADR 0024)                              |
| Término do compromisso só com início, depois dele e no mesmo dia                                                  | execução            | contrato + CHECK `compromisso_horario_coerente`                  |
| Compromisso cancelado só muda depois de reativado                                                                 | execução            | 409 `COMPROMISSO_CANCELADO`                                      |
| Compromisso é cancelado, nunca apagado pela aplicação                                                             | execução            | sem `DELETE` para `execucao_app`                                 |
| Reativação só é confirmada pelo status oficial; conversa (mesmo com "pedido confirmado") não reativa              | equipe              | `ConfirmacaoDeReativacao`, `reativacao.e2e-spec.ts`              |
| A base de reativação é configurada pela unidade e começa vazia (nenhuma regra presumida)                          | equipe              | `configuracao_reativacao`                                        |
| No máximo um acompanhamento de reativação em andamento por consultora; finalizado não muda mais                   | equipe              | índice único parcial + gatilho                                   |
| Contatos de reativação não são reescritos                                                                         | equipe              | `interacao_reativacao` somente acréscimo                         |
| Ativas = A1 + A2 + A3 pelo status oficial do cadastro; o cartão do painel abre a lista filtrada                   | equipe / web        | `STATUS_ATIVOS` + filtro `status=A1,A2,A3`                       |
| Toda consultora tem todos os cursos do catálogo, começando em "sem registro" (nada é gravado antes da marcação)   | desenvolvimento     | ausência de registro = sem registro (ADR 0026)                   |
| Marcar curso de uma consultora não altera as outras                                                               | desenvolvimento     | um registro por curso e consultora (`registro_de_curso_un`)      |
| Os 7 cursos oficiais entram quando a unidade pede, só os que faltam, com a categoria confirmada pela diretora     | desenvolvimento     | `POST /api/cursos/oficiais` + `CURSOS_OFICIAIS`                  |
| Cada curso tem uma das categorias confirmadas (Negócio, Produtos, Carreira, Digital, Liderança, Início)           | desenvolvimento     | `CATEGORIAS_DE_CURSO` + CHECK                                    |
| Curso concluído tem dia de conclusão, que não pode estar no futuro                                                | desenvolvimento     | CHECK + 422 `DATA_NO_FUTURO`                                     |
| Curso é arquivado, nunca apagado; arquivado é somente leitura                                                     | desenvolvimento     | sem `DELETE` + 409 `CURSO_ARQUIVADO`                             |
| Metas não apresentam elegibilidade oficial: metas são números da unidade, e marcos têm o critério em texto        | desenvolvimento     | sem cálculo (ADR 0027)                                           |
| Início confirmado entra nas metas do mês (mês atual pelos números de agora; meses passados pelo fechamento)       | desenvolvimento/web | `/metas` lê `/api/potenciais/resumo` (ADR 0027)                  |
| Mês fechado é somente leitura até ser reaberto; mês futuro não fecha                                              | desenvolvimento     | `on conflict ... where` + 409 `MES_FECHADO`, 422 `MES_NO_FUTURO` |
| Fechado se e somente se inícios, ativas e A3 estiverem gravados                                                   | desenvolvimento     | CHECK `mes_de_metas_fechamento_consistente`                      |
| Pontos são digitados do relatório oficial, só até o mês atual                                                     | desenvolvimento     | 422 `MES_NO_FUTURO`                                              |
| Marco é arquivado, nunca apagado; alcançado nunca no futuro                                                       | desenvolvimento     | sem `DELETE` + 409 `MARCO_ARQUIVADO`, 422 `DATA_NO_FUTURO`       |
| Plano individual sem alterar a trilha padrão: o plano copia as etapas ao nascer, e um não muda o outro            | desenvolvimento     | cópia em `plano_individual.etapas` (ADR 0028)                    |
| Um plano em andamento por consultora; para começar outro, o atual é arquivado                                     | desenvolvimento     | índice único parcial + 409 `PLANO_EM_ANDAMENTO`                  |
| Plano só nasce de trilha não arquivada e com ao menos uma etapa                                                   | desenvolvimento     | 409 `TRILHA_ARQUIVADA`, 422 `TRILHA_SEM_ETAPAS`                  |
| "Assistiu x executou" por etapa do plano, com datas que nunca ficam no futuro                                     | desenvolvimento     | 422 `DATA_NO_FUTURO`                                             |
| Link de etapa só `https://` com domínio                                                                           | contratos           | `linkDaEtapaSchema`                                              |
| Trilha e plano são arquivados, nunca apagados; arquivados são somente leitura                                     | desenvolvimento     | sem `DELETE` + 409 `TRILHA_ARQUIVADA`, `PLANO_ARQUIVADO`         |
| A cliente é da unidade; só a diretora e a administradora veem as clientes                                         | execução            | permissão `cliente` (ADR 0030)                                   |
| A ficha da cliente não tem texto livre nem dado de saúde: só opções fechadas, com termos de cosmético             | contratos/execução  | listas do contrato + CHECK                                       |
| Cliente só entra com a confirmação de 18 anos ou mais, gravada pelo servidor (quando e quem)                      | execução            | `maioridadeConfirmada: true` + colunas `NOT NULL`                |
| Canal preferido não autoriza ofertas; ofertas só para quem tem consentimento registrado                           | execução            | `consentimento_de_ofertas` (ADR 0030)                            |
| Consentimento de ofertas só de acréscimo, com data, canal, texto aceito e quem registrou                          | execução            | só `SELECT` e `INSERT` na tabela                                 |
| Texto do consentimento montado pelo servidor com o nome da unidade; sem o nome, não há concessão                  | execução            | 409 `NOME_DA_CONSULTORA_NAO_CONFIGURADO`                         |
| Data do consentimento nunca no futuro nem antes do último registro                                                | execução            | 422 `DATA_NO_FUTURO`, `DATA_ANTERIOR_AO_ULTIMO_REGISTRO`         |
| Ficha da cliente é arquivada, nunca apagada; arquivada é somente leitura, mas a revogação vale                    | execução            | sem `DELETE` + 409 `CLIENTE_ARQUIVADA`                           |
| Venda atualiza indicadores sem confundir receita com pontos: reais lidos na hora, separados dos pontos            | execução            | `GET /api/vendas/resumo` + painel (ADR 0031)                     |
| Vendas canceladas não entram em nenhum indicador                                                                  | execução            | filtro `cancelada_em is null` no resumo                          |
| Venda não se edita: cancela-se com motivo da lista e registra-se de novo, ligando as duas                         | execução            | `UPDATE` só no cancelamento + CHECK e UNIQUE na substituição     |
| Na devolução ou desistência com dinheiro recebido, o recebido vira estorno, com dia e valor                       | execução            | estorno + 422 `DATA_DO_ESTORNO_OBRIGATORIA`                      |
| No erro de lançamento, os recebimentos são removidos antes de cancelar                                            | execução            | 409 `VENDA_COM_RECEBIMENTOS`                                     |
| Recebimento em partes, nunca acima do que falta; o lançado por engano é removido, sem sumir do histórico          | execução            | 422 `VALOR_ACIMA_DO_SALDO` + `UPDATE` só em `removido_*`         |
| Dia da compra nunca no futuro; o item copia nome, preço e custo da hora                                           | execução            | 422 `DATA_NO_FUTURO` + colunas no `item_da_venda`                |
| Produto do catálogo é arquivado, nunca apagado; nome único na unidade                                             | execução            | sem `DELETE` + 409 `PRODUTO_DUPLICADO`, `PRODUTO_ARQUIVADO`      |
| Passo a passo: aplicar o roteiro cria uma tarefa por etapa, sem módulo paralelo (relatório de 19/12, item 8)      | execução            | `aplicacao_de_roteiro` + `tarefa` (ADR 0035)                     |
| A responsável da etapa é quem a etapa diz que faz; "as duas": a consultora responde e a diretora acompanha        | execução            | `responsavel_consultora_id` e `acompanhante_id` na `tarefa`      |
| A diretora marca a etapa pela consultora sem login, e o histórico guarda quem marcou                              | execução            | gatilho `registrar_auditoria`                                    |
| Prazo "hoje" ou "dia N" em dias corridos a partir do início, no fuso da unidade                                   | contratos/execução  | `somarDias` + `hojeNoFuso`                                       |
| Uma aplicação ativa por roteiro e por pessoa; aplicar de novo só depois de concluir ou cancelar                   | execução            | índice único parcial + 409 `APLICACAO_EM_ANDAMENTO`              |
| Cancelar o passo a passo pede motivo da lista e cancela só as etapas em aberto; as concluídas ficam               | execução            | `motivo_do_cancelamento` + CHECK                                 |
| Progresso do passo a passo = etapas concluídas ÷ total, contado das tarefas a cada leitura                        | execução            | `progresso` da aplicação                                         |
| Roteiro aplicado a um potencial que vira consultora continua ligado à pessoa                                      | execução            | vínculo não muda na conversão (ponta a ponta)                    |
| Roteiro é arquivado, nunca apagado; arquivado não se aplica nem se edita, e as aplicações feitas continuam        | execução            | sem `DELETE` + 409 `ROTEIRO_ARQUIVADO`                           |

## Previstas (com o evento que liga os serviços)

| Regra (PDF)                           | Dono                | Quem reage              | Evento                  |
| ------------------------------------- | ------------------- | ----------------------- | ----------------------- |
| Reativação confirmada entra nas metas | equipe (reativação) | desenvolvimento (metas) | `reativacao.confirmada` |

Consumidores tratam duplicatas e eventos fora de ordem ([arquitetura/eventos.md](../arquitetura/eventos.md)). Em
08/12/2026, as metas passaram a ler os inícios do mês na hora e a gravar o fechamento confirmado, sem consumir
`potencial.convertido` nem `reativacao.confirmada` ([ADR 0027](../adr/0027-metas-com-fechamento-mensal.md)). Em
10/12/2026, a regra "venda atualiza indicadores" saiu desta lista: o painel lê o resumo das vendas na hora, sem o
evento `venda.registrada` ([ADR 0031](../adr/0031-vendas-com-catalogo-e-recebimentos.md)). A
reativação confirmada aparece nas metas pelo status oficial (ativas e A3). Consumir os eventos fica para quando a
importação do Em Sintonia trouxer os números oficiais por mês.

## Confirmadas pela diretora, ainda sem código

Respostas de 05/12/2026. O que ainda falta confirmar em cada uma está nas [pendências](pendencias.md).

| Regra                                                                                                                                 | Onde vai entrar      |
| ------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| Fica ativa (A1) quem faz pedido de pelo menos 225 pontos no mês. O status continua vindo do cadastro oficial: o sistema não o calcula | referência nas metas |
| O 2 + 2 + 2 é o pós-venda: contato com a cliente 2 dias, 2 semanas e 2 meses depois da compra                                         | clientes e vendas    |
| A consultora vê só os próprios dados (trilha, cursos, agenda, tarefas, passo a passo e metas)                                         | todos os serviços    |
