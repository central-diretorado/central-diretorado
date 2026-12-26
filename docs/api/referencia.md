# Referência da API

Base: o domínio da web (`https://<domínio>/api`; em desenvolvimento `http://localhost:3000/api`, que o Next
encaminha ao gateway). Tudo em JSON. Erros em Problem Details: [erros.md](erros.md).
Os schemas de entrada e saída estão em `packages/contratos` (fonte da verdade).

## Listas: paginação e ordenação

As listas paginadas aceitam `pagina` (a partir de 1) e `tamanhoPagina` (até 100; padrão 20). As da tabela abaixo
também aceitam a ordenação pelo cabeçalho da tela:

- `ordenarPor`: uma das colunas da rota. A lista é fechada no contrato (`COLUNAS_ORDENAVEIS_DE_*`, em
  `@central/contratos`); outro valor dá 400 `VALIDACAO`, e nenhum texto da URL chega ao SQL.
- `sentido`: `crescente` (padrão) ou `decrescente`; outro valor dá 400. Sem `ordenarPor`, vale a ordem de sempre da
  lista e o `sentido` não muda nada.
- A ordem vale para a base inteira, não só para a página aberta. No empate vale a ordem de sempre, e o `id` no fim
  deixa a paginação estável. Vazios ficam no fim nos dois sentidos. Etapa e prioridade seguem a ordem do contrato (o
  funil; alta, média e baixa), não a do alfabeto.

| Rota                       | `ordenarPor`                                                   | Ordem de sempre                                   |
| -------------------------- | -------------------------------------------------------------- | ------------------------------------------------- |
| `GET /api/consultoras`     | `nome`, `codigoMk`, `statusOficial`                            | nome                                              |
| `GET /api/potenciais`      | `nome`, `etapa`, `proximoContatoEm`                            | próximo contato (sem data no fim), nome           |
| `GET /api/reativacao/base` | `nome`, `statusOficial`, `ultimoContatoEm`, `proximoContatoEm` | próximo contato (sem acompanhamento no fim), nome |
| `GET /api/clientes`        | `nome`                                                         | nome                                              |
| `GET /api/tarefas`         | `prazo`, `prioridade`, `titulo`                                | prazo (sem prazo no fim), prioridade, título      |
| `GET /api/produtos`        | `nome` (sem diferença de maiúsculas), `precoEmCentavos`        | nome                                              |
| `GET /api/vendas`          | `data`                                                         | data, a mais recente primeiro                     |

## Autenticação (`/api/auth/*`, Better Auth)

| Método e rota                                   | Para quê                                                     |
| ----------------------------------------------- | ------------------------------------------------------------ |
| `POST /api/auth/sign-in/email`                  | Entrar (`{ email, password }`); devolve cookie de sessão     |
| `POST /api/auth/sign-out`                       | Sair (revoga a sessão)                                       |
| `GET /api/auth/get-session`                     | Sessão atual (`null` se não houver)                          |
| `POST /api/auth/reset-password`                 | Definir senha com o token do link (`{ newPassword, token }`) |
| `POST /api/auth/change-password`                | Trocar a senha logado                                        |
| `GET /api/auth/organization/list`               | Unidades da pessoa                                           |
| `POST /api/auth/organization/set-active`        | Escolher a unidade ativa (`{ organizationId }`)              |
| `GET /api/auth/organization/get-active-member`  | Papel na unidade ativa                                       |
| `GET /api/auth/organization/list-members`       | Membros (exige `equipe:ler`)                                 |
| `POST /api/auth/organization/invite-member`     | Convidar (`{ email, role, organizationId }`)                 |
| `GET /api/auth/organization/list-invitations`   | Convites da unidade (exige `equipe:ler`)                     |
| `POST /api/auth/organization/cancel-invitation` | Cancelar convite                                             |
| `POST /api/auth/organization/accept-invitation` | Aceitar convite (logado com o e-mail convidado)              |
| `POST /api/auth/organization/remove-member`     | Remover acesso de alguém                                     |

Rotas desligadas (404): `sign-up/email`, `organization/create`, `organization/delete`, `update-session` e,
sem e-mail configurado, `request-password-reset`. Lista completa do Better Auth:
documentação da biblioteca (plugin de organização).

## Convites

`POST /api/convites/{id}/cadastro` — sem login. Corpo `{ nome, senha }` (objeto estrito). Respostas: `201 { email }`,
`400 VALIDACAO`, `404 CONVITE_INVALIDO`, `409 CONTA_EXISTENTE`, `429`.

## Consultoras

Todas exigem sessão e unidade ativa (o gateway troca por token de contexto).

| Método e rota                                                                                                        | Permissão             | Resposta                                        |
| -------------------------------------------------------------------------------------------------------------------- | --------------------- | ----------------------------------------------- |
| `GET /api/consultoras?busca=&status=&situacao=ativas\|arquivadas\|todas&ordenarPor=&sentido=&pagina=&tamanhoPagina=` | `consultora:ler`      | `Pagina<Consultora>` (máx. 100 por página)      |
| `GET /api/consultoras/resumo`                                                                                        | `consultora:ler`      | `{ total, arquivadas, porStatus[] }`            |
| `GET /api/consultoras/{id}`                                                                                          | `consultora:ler`      | `Consultora` (404 se de outra unidade)          |
| `POST /api/consultoras`                                                                                              | `consultora:criar`    | `201 Consultora`                                |
| `PATCH /api/consultoras/{id}`                                                                                        | `consultora:editar`   | `Consultora`                                    |
| `POST /api/consultoras/{id}/arquivar`                                                                                | `consultora:arquivar` | `Consultora` (idempotente)                      |
| `POST /api/consultoras/{id}/reativar`                                                                                | `consultora:arquivar` | `Consultora` (idempotente)                      |
| `GET /api/consultoras/{id}/historico`                                                                                | `auditoria:ler`       | `Alteracao[]` (até 200, mais recentes primeiro) |

`status` aceita um ou mais códigos separados por vírgula (até 20): `status=A1,A2,A3` traz as ativas, e `A_CONFIRMAR`
traz quem não tem status oficial, sozinho ou junto com outros códigos. `situacao=ativas`, o padrão, é o cadastro não
arquivado, não o status. `ids=<id>,<id>` (até 100) traz só essas consultoras,
para outra tela mostrar nomes de uma vez ([ADR 0021](../adr/0021-referencias-entre-servicos-por-id.md)); use
junto `situacao=todas` para incluir as arquivadas.

Erros específicos: `CODIGO_MK_DUPLICADO` (409), `INICIADORA_INVALIDA` (422), `CONSULTORA_NAO_ENCONTRADA` (404).

## Potenciais

Todas exigem sessão e unidade ativa.

| Método e rota                                                                                  | Permissão                                  | Resposta                                                                     |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------- |
| `GET /api/potenciais?busca=&etapa=&atrasados=true&ordenarPor=&sentido=&pagina=&tamanhoPagina=` | `potencial:ler`                            | `Pagina<Potencial>` (máx. 100 por página)                                    |
| `GET /api/potenciais/resumo`                                                                   | `potencial:ler`                            | `{ contatosHoje, iniciosNoMes, retornosAtrasados, emAndamento, porEtapa[] }` |
| `GET /api/potenciais/{id}`                                                                     | `potencial:ler`                            | `Potencial` (404 se de outra unidade)                                        |
| `POST /api/potenciais`                                                                         | `potencial:criar`                          | `201 Potencial` (exige `maioridadeConfirmada: true`)                         |
| `PATCH /api/potenciais/{id}`                                                                   | `potencial:editar`                         | `Potencial` (409 se já convertido)                                           |
| `GET /api/potenciais/{id}/interacoes`                                                          | `potencial:ler`                            | `Interacao[]` (até 200, mais recentes primeiro)                              |
| `POST /api/potenciais/{id}/interacoes`                                                         | `potencial:editar`                         | `201 Interacao`                                                              |
| `POST /api/potenciais/{id}/conversao`                                                          | `potencial:converter` e `consultora:criar` | `{ potencial, consultora }`                                                  |

`etapa`: uma etapa (`novo_contato`, `abordado`, `interessado`, `apresentacao`, `follow_up`, `inicio`,
`arquivado`), `em_andamento` (padrão) ou `todas`. `PATCH` e contatos não aceitam `inicio`: só a conversão.
`ids=<id>,<id>` (até 100) traz só esses potenciais; use junto `etapa=todas` para qualquer etapa.

Corpo da conversão: `{ "modo": "criar", "codigoMk"?, "dataInicio"?, "iniciadoraId"? }` (data de início padrão:
hoje; iniciadora padrão: a do potencial) ou `{ "modo": "vincular", "consultoraId" }`.

Erros específicos: `POTENCIAL_NAO_ENCONTRADO` (404), `POTENCIAL_JA_CONVERTIDO` (409), `CONSULTORA_JA_VINCULADA`
(409), `CODIGO_MK_DUPLICADO` (409), `CONSULTORA_INVALIDA` (422), `INICIADORA_INVALIDA` (422), `DATA_NO_FUTURO` (422).

## Reativação

Todas exigem sessão e unidade ativa. Não existe rota para marcar "reativada": quem confirma é a gravação do status
oficial no cadastro da consultora (`PATCH /api/consultoras/{id}`), na mesma transação
([ADR 0025](../adr/0025-reativacao-confirmada-pelo-status-oficial.md)).

| Método e rota                                                                                                            | Permissão               | Resposta                                                                       |
| ------------------------------------------------------------------------------------------------------------------------ | ----------------------- | ------------------------------------------------------------------------------ |
| `GET /api/reativacao/configuracao`                                                                                       | `reativacao:ler`        | `{ statusElegiveis[], statusAtivos[], configurada, atualizadoEm }`             |
| `PUT /api/reativacao/configuracao`                                                                                       | `reativacao:configurar` | a configuração salva; confirma quem já está com status ativo                   |
| `GET /api/reativacao/resumo`                                                                                             | `reativacao:ler`        | `{ configurada, baseElegivel, emContato, retornosAtrasados, reativadasNoMes }` |
| `GET /api/reativacao/base?busca=&status=&acompanhamento=&atrasados=true&ordenarPor=&sentido=&pagina=&tamanhoPagina=`     | `reativacao:ler`        | `Pagina<ItemDaBaseDaReativacao>` (máx. 100 por página)                         |
| `GET /api/reativacao/acompanhamentos?situacao=&consultoraId=&atrasados=true&reativadasNoMes=true&pagina=&tamanhoPagina=` | `reativacao:ler`        | `Pagina<AcompanhamentoDeReativacao>`                                           |
| `POST /api/reativacao/acompanhamentos`                                                                                   | `reativacao:editar`     | `201 AcompanhamentoDeReativacao`                                               |
| `GET /api/reativacao/acompanhamentos/{id}`                                                                               | `reativacao:ler`        | `AcompanhamentoDeReativacao` (404 se de outra unidade)                         |
| `PATCH /api/reativacao/acompanhamentos/{id}`                                                                             | `reativacao:editar`     | `AcompanhamentoDeReativacao` (409 se finalizado)                               |
| `GET /api/reativacao/acompanhamentos/{id}/interacoes`                                                                    | `reativacao:ler`        | `InteracaoDeReativacao[]` (até 200, mais recentes primeiro)                    |
| `POST /api/reativacao/acompanhamentos/{id}/interacoes`                                                                   | `reativacao:editar`     | `201 InteracaoDeReativacao`                                                    |
| `POST /api/reativacao/acompanhamentos/{id}/encerramento`                                                                 | `reativacao:editar`     | `AcompanhamentoDeReativacao`                                                   |

Corpo da configuração: `{ "statusElegiveis": ["P1", ...], "statusAtivos": ["A1", ...] }`, com até 20 códigos oficiais
em cada lista, normalizados em maiúsculas, sem repetição e em ordem; o mesmo status nas duas listas é recusado. Na
base, `acompanhamento` é `todas` (padrão), `em_andamento` ou `sem_acompanhamento`, e `status` filtra por um dos status
da base. Nos acompanhamentos, `situacao` é `em_andamento` (padrão), `reativada`, `encerrada` ou `todas`;
`reativadasNoMes=true` traz só as reativadas no mês corrente. Abrir: `{ "consultoraId", "etapa"?, "proximaAcao"?,
"proximoContatoEm"?, "observacoes"? }`. Encerrar: `{ "motivo" }`.

Erros específicos: `ACOMPANHAMENTO_NAO_ENCONTRADO` (404), `ACOMPANHAMENTO_JA_ABERTO` (409), `ACOMPANHAMENTO_FINALIZADO`
(409), `CONSULTORA_INVALIDA` (422), `CONSULTORA_ARQUIVADA` (422), `CONSULTORA_FORA_DA_BASE` (422), `DATA_NO_FUTURO`
(422).

## Tarefas

Serviço de execução ([servicos/execucao.md](../servicos/execucao.md#tarefas)). Todas exigem sessão e unidade ativa.

| Método e rota                                                                                                                                | Permissão       | Resposta                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------- | --------------- | ----------------------------------------------------------------- |
| `GET /api/tarefas?busca=&estado=&prioridade=&responsavel=&vencidas=true&vinculoTipo=&vinculoId=&ordenarPor=&sentido=&pagina=&tamanhoPagina=` | `tarefa:ler`    | `Pagina<Tarefa>` (máx. 100 por página)                            |
| `GET /api/tarefas/resumo`                                                                                                                    | `tarefa:ler`    | `{ abertas, vencidas, vencemHoje, concluidasNoMes, porEstado[] }` |
| `GET /api/tarefas/{id}`                                                                                                                      | `tarefa:ler`    | `Tarefa` (404 se de outra unidade)                                |
| `POST /api/tarefas`                                                                                                                          | `tarefa:criar`  | `201 Tarefa`                                                      |
| `PATCH /api/tarefas/{id}`                                                                                                                    | `tarefa:editar` | `Tarefa` (409 se concluída ou cancelada)                          |
| `POST /api/tarefas/{id}/conclusao`                                                                                                           | `tarefa:editar` | `Tarefa` (409 se já concluída ou cancelada)                       |
| `POST /api/tarefas/{id}/reabertura`                                                                                                          | `tarefa:editar` | `Tarefa` (volta a pendente; idempotente se já aberta)             |

Filtros da lista: `estado` é um estado (`pendente`, `em_andamento`, `em_espera`, `concluida`, `cancelada`),
`abertas` (padrão: os três primeiros) ou `todas`; `responsavel` é `eu` (a pessoa da sessão) ou o ID de uma
pessoa; `vinculoTipo` (`consultora` ou `potencial`) e `vinculoId` vão juntos. Ordem: prazo (vencidas
primeiro, sem prazo no fim) e, no mesmo prazo, prioridade.

Corpo da criação: `{ titulo, descricao?, prioridade? (alta|media|baixa, padrão media), estado? (aberto,
padrão pendente), prazo?, responsavelId?, responsavelConsultoraId?, acompanhanteId?, vinculo? }`. A responsável é
uma pessoa com acesso (`responsavelId`) ou uma consultora, mesmo sem login (`responsavelConsultoraId`), nunca as duas
(400). Sem nenhuma das duas, a responsável é quem cria; `null` deixa sem responsável. `acompanhanteId` é a pessoa com
acesso que acompanha a tarefa sem ser a responsável. `vinculo` é `{ "tipo": "consultora" | "potencial", "id" }` ou
`null`. O `PATCH` aceita os mesmos campos (ao menos um) e `estado: "cancelada"`, mas não `concluida`: concluir tem
rota própria, com `{ resultado?, concluidaEm? }` (padrão: hoje; no futuro, recusado). No `PATCH`, informar uma
responsável tira a outra.

`Tarefa` traz também `aplicacaoDeRoteiroId`: o passo a passo de onde a tarefa nasceu, ou `null`
([Passo a passo](#passo-a-passo)).

Erros específicos: `TAREFA_NAO_ENCONTRADA` (404), `TAREFA_ENCERRADA` (409), `DATA_NO_FUTURO` (422),
`ETAPA_DO_ROTEIRO` (409: a etapa de um passo a passo não é cancelada sozinha nem muda de vínculo) e
`APLICACAO_CANCELADA` (409: a etapa de um passo a passo cancelado não reabre).

## Agenda

Serviço de execução ([servicos/execucao.md](../servicos/execucao.md#agenda)). Todas exigem sessão e unidade ativa.

| Método e rota                                                                                               | Permissão            | Resposta                                                     |
| ----------------------------------------------------------------------------------------------------------- | -------------------- | ------------------------------------------------------------ |
| `GET /api/agenda?de=&ate=&estado=&tipo=&responsavel=&vinculoTipo=&vinculoId=&ordem=&pagina=&tamanhoPagina=` | `compromisso:ler`    | `Pagina<Compromisso>` (máx. 100 por página)                  |
| `GET /api/agenda/{id}`                                                                                      | `compromisso:ler`    | `Compromisso` (404 se de outra unidade)                      |
| `POST /api/agenda`                                                                                          | `compromisso:criar`  | `201 Compromisso`                                            |
| `PATCH /api/agenda/{id}`                                                                                    | `compromisso:editar` | `Compromisso` (409 se cancelado)                             |
| `POST /api/agenda/{id}/reativacao`                                                                          | `compromisso:editar` | `Compromisso` (volta a agendado; idempotente se já agendado) |

Dia e hora são os do relógio da unidade, sem fuso no valor: `data` é `"AAAA-MM-DD"` (de 2000 a 2099) e
`horaInicio` e `horaFim` são `"HH:MM"` ([ADR 0024](../adr/0024-dia-e-hora-no-relogio-da-unidade.md)).

Filtros da lista:

- `de` e `ate`: período, com os dois dias incluídos;
- `estado`: `agendado` (padrão), `cancelado` ou `todos`;
- `tipo`: `entrevista_de_inicio`, `apresentacao`, `treinamento`, `retorno` ou `reuniao`;
- `responsavel`: `eu` (a pessoa da sessão) ou o ID de uma pessoa;
- `vinculoTipo` (`consultora` ou `potencial`) e `vinculoId`, sempre juntos;
- `ordem`: `crescente` (padrão: dia e horário, com os sem horário primeiro no dia) ou `decrescente` (o
  histórico, do mais recente para trás).

Corpo da criação: `{ titulo, tipo, data, horaInicio?, horaFim?, local?, descricao?, responsavelId?, vinculo? }`.

- O término só vale com início e precisa ser depois dele.
- Sem `responsavelId`, o responsável é quem cria; `null` deixa sem responsável.
- `vinculo` é `{ "tipo": "consultora" | "potencial", "id" }` ou `null`.

O `PATCH` aceita os mesmos campos (ao menos um) e `estado: "cancelado"`, para cancelar. `horaInicio` e
`horaFim` vão sempre juntos (`null` para tirar), senão o término poderia ficar antes de um início já guardado.

Erros específicos: `COMPROMISSO_NAO_ENCONTRADO` (404), `COMPROMISSO_CANCELADO` (409).

## Clientes

Serviço de execução ([servicos/execucao.md](../servicos/execucao.md#clientes)). Todas exigem sessão e unidade ativa.

| Método e rota                                                                         | Permissão            | Resposta                                                  |
| ------------------------------------------------------------------------------------- | -------------------- | --------------------------------------------------------- |
| `GET /api/clientes?busca=&situacao=&ids=&ordenarPor=&sentido=&pagina=&tamanhoPagina=` | `cliente:ler`        | `Pagina<Cliente>` (máx. 100 por página)                   |
| `GET /api/clientes/{id}`                                                              | `cliente:ler`        | `Cliente` (404 se de outra unidade)                       |
| `POST /api/clientes`                                                                  | `cliente:criar`      | `201 Cliente`                                             |
| `PATCH /api/clientes/{id}`                                                            | `cliente:editar`     | `Cliente` (409 se arquivada)                              |
| `POST /api/clientes/{id}/arquivar`                                                    | `cliente:editar`     | `Cliente` (idempotente)                                   |
| `POST /api/clientes/{id}/desarquivar`                                                 | `cliente:editar`     | `Cliente` (idempotente)                                   |
| `GET /api/clientes/{id}/consentimentos`                                               | `cliente:ler`        | `ConsentimentoDeOfertas[]`, do mais recente para o antigo |
| `POST /api/clientes/{id}/consentimentos`                                              | `cliente:editar`     | `201 Cliente`, com o registro novo                        |
| `GET /api/clientes/configuracao`                                                      | `cliente:ler`        | `ConfiguracaoDeClientes`                                  |
| `PUT /api/clientes/configuracao`                                                      | `cliente:configurar` | `ConfiguracaoDeClientes`                                  |

Filtros da lista:

- `busca`: parte do nome, do e-mail ou do telefone (no telefone, só os dígitos contam);
- `situacao`: `ativas` (padrão), `arquivadas` ou `todas`;
- `ids`: até 100 IDs separados por vírgula.

Corpo da criação: `{ nome, telefone?, email?, tipoDePele?, necessidades?, interesses?, canalPreferido?,
maioridadeConfirmada: true }`.

- `tipoDePele`: `seca`, `normal`, `mista` ou `oleosa`;
- `necessidades`: lista com `hidratacao`, `oleosidade`, `cravos_e_poros`, `manchas`, `linhas_finas_e_firmeza`,
  `luminosidade`, `protecao_solar` e `area_dos_olhos`;
- `interesses`: lista com `cuidados_com_a_pele`, `maquiagem`, `fragrancias`, `corpo_e_banho`, `linha_masculina` e
  `kits_e_presentes`;
- `canalPreferido`: `whatsapp`, `ligacao`, `email` ou `presencial`. Não autoriza ofertas;
- texto vazio apaga a opção única; a lista é guardada sem repetição e na ordem acima;
- `maioridadeConfirmada` precisa ser `true`. A resposta traz `maioridadeConfirmadaEm` e `maioridadeConfirmadaPor`,
  gravados pelo servidor.

O `PATCH` aceita os mesmos campos (ao menos um), sem `maioridadeConfirmada`.

Corpo do consentimento: `{ consente, data, canal }`.

- `consente`: `true` registra a concessão e `false`, a revogação;
- `data`: `"AAAA-MM-DD"`, a partir de 2000, nunca no futuro nem antes do último registro;
- `canal`: os mesmos valores do canal preferido;
- o texto não vai no corpo. Na concessão, o servidor grava o texto montado com o nome da configuração. Também grava
  `registradoEm`, `registradoPor` e `registradoPorNome`, da sessão.

A `Cliente` traz o último registro em `consentimentoDeOfertas` (`null` quando não há registro, o que vale como "não").

Corpo da configuração: `{ nomeDaConsultora }`, de 2 a 120 caracteres, em uma linha. A resposta traz também
`textoDoConsentimento`, o texto que a próxima concessão vai gravar (`null` sem o nome).

Erros específicos:

- `CLIENTE_NAO_ENCONTRADA` (404);
- `CLIENTE_ARQUIVADA` (409);
- `NOME_DA_CONSULTORA_NAO_CONFIGURADO` (409);
- `CONSENTIMENTO_SEM_MUDANCA` (409);
- `DATA_NO_FUTURO` (422);
- `DATA_ANTERIOR_AO_ULTIMO_REGISTRO` (422).

## Vendas

Serviço de execução ([servicos/execucao.md](../servicos/execucao.md#vendas)). Todas exigem sessão e unidade ativa.
Valores sempre em **centavos inteiros** (`4990` = R$ 49,90), de 0 a 100.000.000.

| Método e rota                                                                           | Permissão        | Resposta                                |
| --------------------------------------------------------------------------------------- | ---------------- | --------------------------------------- |
| `GET /api/produtos?busca=&situacao=&ordenarPor=&sentido=&pagina=&tamanhoPagina=`        | `produto:ler`    | `Pagina<Produto>` (máx. 100 por página) |
| `GET /api/produtos/{id}`                                                                | `produto:ler`    | `Produto` (404 se de outra unidade)     |
| `POST /api/produtos`                                                                    | `produto:criar`  | `201 Produto`                           |
| `PATCH /api/produtos/{id}`                                                              | `produto:editar` | `Produto` (409 se arquivado)            |
| `POST /api/produtos/{id}/arquivar`                                                      | `produto:editar` | `Produto` (idempotente)                 |
| `POST /api/produtos/{id}/desarquivar`                                                   | `produto:editar` | `Produto` (idempotente)                 |
| `GET /api/vendas/resumo?mes=AAAA-MM`                                                    | `venda:ler`      | `ResumoDasVendas`                       |
| `GET /api/vendas?mes=&clienteId=&situacao=&ordenarPor=&sentido=&pagina=&tamanhoPagina=` | `venda:ler`      | `Pagina<Venda>` (máx. 100 por página)   |
| `GET /api/vendas/{id}`                                                                  | `venda:ler`      | `Venda` (404 se de outra unidade)       |
| `POST /api/vendas`                                                                      | `venda:criar`    | `201 Venda`                             |
| `POST /api/vendas/{id}/recebimentos`                                                    | `venda:editar`   | `201 Venda`, com o recebimento novo     |
| `POST /api/vendas/{id}/recebimentos/{recebimentoId}/remover`                            | `venda:editar`   | `Venda` (idempotente)                   |
| `POST /api/vendas/{id}/cancelar`                                                        | `venda:editar`   | `Venda`, com o estorno quando houver    |

Filtros:

- produtos: `busca` (parte do nome) e `situacao` (`ativos`, padrão, `arquivados` ou `todos`); ordem de nome;
- vendas: `mes` (dia da compra no mês; sem ele, todas), `clienteId` e `situacao` (`todas`, padrão, `a_receber`,
  `recebidas` ou `canceladas`); da compra mais recente para a mais antiga.

Corpo do produto: `{ nome, precoEmCentavos, custoEmCentavos? }`. O nome tem de 2 a 120 caracteres, em uma linha, e é
único na unidade sem diferenciar maiúsculas. `custoEmCentavos` pode ser `null` (desconhecido). O `PATCH` aceita os
mesmos campos (ao menos um).

Corpo da venda: `{ clienteId, data, itens, substituiVendaId? }`.

- `data`: `"AAAA-MM-DD"`, o dia da compra, a partir de 2000 e nunca no futuro;
- `itens`: de 1 a 50, cada um `{ produtoId, quantidade, precoUnitarioEmCentavos, custoUnitarioEmCentavos }`, com
  quantidade de 1 a 999 e o custo obrigatório no corpo (`null` quando desconhecido). O nome do produto vem do catálogo;
- `substituiVendaId`: a venda cancelada que esta substitui ("Registrar de novo").

Corpo do recebimento: `{ data, valorEmCentavos }`, com o valor maior que zero e no máximo o que falta receber.

Corpo do cancelamento: `{ motivo, dataDoEstorno? }`. O `motivo` é `erro_de_lancamento`, `devolucao` ou
`desistencia`. `dataDoEstorno` é obrigatória na devolução e na desistência de venda com dinheiro recebido.

A `Venda` traz:

- `itens`, cada um com `totalEmCentavos`;
- `totalEmCentavos`, `custoEmCentavos` (`null` se algum item está sem custo), `recebidoEmCentavos` (recebido menos
  estornado, sem os removidos) e `saldoEmCentavos` (zero na cancelada);
- `situacao`: `a_receber`, `recebida` ou `cancelada`;
- `movimentos`: recebimentos e estornos, com `removidoEm` e `removidoPorNome` no recebimento removido;
- `cancelamento` (`{ motivo, canceladaEm, canceladaPorNome }` ou `null`), `substituiVendaId` e
  `substituidaPorVendaId`.

O `ResumoDasVendas` não conta as vendas canceladas: `quantidadeDeVendas`, `clientesAtendidas`, `vendidoEmCentavos`,
`custoEmCentavos`, `itensSemCusto`, `lucroBrutoEmCentavos` (`null` com item sem custo), `recebidoNoMesEmCentavos`
(pelo dia do pagamento) e `aReceberEmCentavos` (de todos os meses). Não são pontos.

Erros específicos:

- `PRODUTO_NAO_ENCONTRADO`, `VENDA_NAO_ENCONTRADA`, `RECEBIMENTO_NAO_ENCONTRADO` e `CLIENTE_NAO_ENCONTRADA` (404);
- `PRODUTO_ARQUIVADO`, `PRODUTO_DUPLICADO` e `CLIENTE_ARQUIVADA` (409);
- `VENDA_CANCELADA`, `VENDA_JA_CANCELADA`, `VENDA_JA_RECEBIDA`, `VENDA_COM_RECEBIMENTOS`, `VENDA_NAO_CANCELADA` e
  `VENDA_JA_SUBSTITUIDA` (409);
- `DATA_NO_FUTURO`, `PRODUTO_INDISPONIVEL`, `VALOR_ACIMA_DO_SALDO`, `DATA_DO_ESTORNO_OBRIGATORIA`,
  `ESTORNO_ANTES_DO_RECEBIMENTO` e `VENDA_SUBSTITUIDA_NAO_ENCONTRADA` (422).

## Universidade MK

Serviço de desenvolvimento ([servicos/desenvolvimento.md](../servicos/desenvolvimento.md#universidade-mk)). Todas
exigem sessão e unidade ativa.

| Método e rota                                   | Permissão         | Resposta                                                             |
| ----------------------------------------------- | ----------------- | -------------------------------------------------------------------- |
| `GET /api/cursos?situacao=&categoria=&busca=`   | `curso:ler`       | `Curso[]` (no máximo 100: o limite por unidade)                      |
| `GET /api/cursos/resumo`                        | `curso:ler`       | `{ cursosAtivos, concluidosNoMes }`                                  |
| `GET /api/cursos/registros?consultoraId=`       | `curso:ler`       | `RegistroDeCurso[]` (os da consultora, um por curso)                 |
| `GET /api/cursos/{id}`                          | `curso:ler`       | `Curso` (404 se de outra unidade)                                    |
| `GET /api/cursos/{id}/registros?consultoraIds=` | `curso:ler`       | `RegistroDeCurso[]` (só das consultoras informadas, até 100)         |
| `POST /api/cursos`                              | `curso:criar`     | `201 Curso`                                                          |
| `POST /api/cursos/oficiais`                     | `curso:criar`     | `{ incluidos: Curso[] }` (só os oficiais que faltavam; idempotente)  |
| `PATCH /api/cursos/{id}`                        | `curso:editar`    | `Curso` (409 se arquivado)                                           |
| `POST /api/cursos/{id}/arquivar`                | `curso:editar`    | `Curso` (idempotente)                                                |
| `POST /api/cursos/{id}/desarquivar`             | `curso:editar`    | `Curso` (idempotente)                                                |
| `PUT /api/cursos/{id}/registros/{consultoraId}` | `curso:registrar` | `RegistroDeCurso` (cria ou substitui; 409 se o curso está arquivado) |

`Curso` traz `titulo`, `categoria` (`negocio`, `produtos`, `carreira`, `digital`, `lideranca` ou `inicio`),
`arquivadoEm` e as contagens `concluidos` e `naoRealizados` (registros de todas as consultoras, arquivadas
inclusive). Na lista, `situacao` é `ativos` (padrão), `arquivados` ou `todos`, e a ordem é a de inclusão (os
oficiais na ordem do PDF).

Corpo da criação: `{ titulo, categoria }`. O `PATCH` aceita os mesmos campos (ao menos um). O título é único na
unidade, sem diferença de maiúsculas e contando os arquivados.

Corpo do registro: `{ status, concluidoEm?, observacoes? }`. `status` é `sem_registro`, `nao_realizado` ou
`concluido`. `concluidoEm` só vale com `concluido` (padrão: hoje; no futuro, recusado). O `PUT` substitui o
registro inteiro: sem `observacoes`, as anteriores somem. Consultora sem registro está `sem_registro` e não aparece
nas listas de registros.

Erros específicos: `CURSO_NAO_ENCONTRADO` (404), `CURSO_DUPLICADO` (409), `CURSO_ARQUIVADO` (409),
`LIMITE_DE_CURSOS` (409), `DATA_NO_FUTURO` (422).

## Metas

Serviço de desenvolvimento ([servicos/desenvolvimento.md](../servicos/desenvolvimento.md#metas)). Todas exigem
sessão e unidade ativa. O mês vai na rota como `AAAA-MM` (de 2000 a 2099).

| Método e rota                             | Permissão     | Resposta                                                                 |
| ----------------------------------------- | ------------- | ------------------------------------------------------------------------ |
| `GET /api/metas?de=&ate=`                 | `meta:ler`    | `MesDeMetas[]` (só os meses com algo gravado, do mais recente para trás) |
| `GET /api/metas/{mes}`                    | `meta:ler`    | `MesDeMetas` (vazio, sem 404, se nada foi gravado)                       |
| `PUT /api/metas/{mes}`                    | `meta:editar` | `MesDeMetas` (cria ou substitui; 409 se fechado)                         |
| `POST /api/metas/{mes}/fechamento`        | `meta:editar` | `MesDeMetas` (409 se já fechado; 422 se mês futuro)                      |
| `POST /api/metas/{mes}/reabertura`        | `meta:editar` | `MesDeMetas` (idempotente)                                               |
| `GET /api/metas/marcos?situacao=`         | `meta:ler`    | `Marco[]` (no máximo 50: o limite por unidade)                           |
| `GET /api/metas/marcos/{id}`              | `meta:ler`    | `Marco` (404 se de outra unidade)                                        |
| `POST /api/metas/marcos`                  | `meta:editar` | `201 Marco`                                                              |
| `PATCH /api/metas/marcos/{id}`            | `meta:editar` | `Marco` (409 se arquivado)                                               |
| `POST /api/metas/marcos/{id}/arquivar`    | `meta:editar` | `Marco` (idempotente)                                                    |
| `POST /api/metas/marcos/{id}/desarquivar` | `meta:editar` | `Marco` (idempotente)                                                    |

`MesDeMetas` traz `mes`, as metas (`metaPontos`, `metaInicios`, `metaAtivas`, `metaA3`), os realizados (`pontos`,
`inicios`, `ativas`, `a3`), `observacoes`, `fechadoEm` e `atualizadoEm`. Número nulo = sem meta ou sem dado.
`inicios`, `ativas` e `a3` só existem com o mês fechado. Mês sem nada gravado tem tudo nulo, inclusive
`atualizadoEm`.

No histórico, sem `de` e `ate` vêm os 12 meses até o atual. Só com `de`, vêm 12 meses a partir dele; só com `ate`,
os 12 até ele. O intervalo tem no máximo 36 meses.

Corpo do `PUT`: `{ metaPontos?, metaInicios?, metaAtivas?, metaA3?, pontos?, observacoes? }`, números inteiros de 0
a 10.000.000 ou nulos. O `PUT` substitui tudo: campo ausente fica vazio. `pontos` (realizado) só no mês atual ou num
mês passado.

Corpo do fechamento: `{ inicios, ativas, a3, pontos? }`. Inícios, ativas e A3 são obrigatórios. Sem `pontos`, os
pontos já digitados ficam; `pontos: null` os apaga. A reabertura apaga `inicios`, `ativas`, `a3` e `fechadoEm`, e
mantém metas e pontos.

`Marco` traz `nome`, `criterio`, `dataAlvo`, `alcancadoEm`, `observacoes` e `arquivadoEm`. Corpo da criação:
`{ nome, criterio?, dataAlvo?, alcancadoEm?, observacoes? }`. O `PATCH` aceita os mesmos campos (ao menos um). O
nome é único na unidade, sem diferença de maiúsculas e contando os arquivados. Na lista, `situacao` é `ativos`
(padrão), `arquivados` ou `todos`, e a ordem é pela data-alvo, com os sem data no fim.

Erros específicos: `MES_FECHADO` (409), `MES_NO_FUTURO` (422), `MARCO_NAO_ENCONTRADO` (404), `MARCO_DUPLICADO`
(409), `MARCO_ARQUIVADO` (409), `LIMITE_DE_MARCOS` (409), `DATA_NO_FUTURO` (422).

## Trilhas individuais

Serviço de desenvolvimento ([servicos/desenvolvimento.md](../servicos/desenvolvimento.md#trilhas-individuais)).
Todas exigem sessão e unidade ativa. `{etapaId}` é o ID fixo da etapa, que vem em `etapas[].id`.

| Método e rota                                               | Permissão          | Resposta                                                          |
| ----------------------------------------------------------- | ------------------ | ----------------------------------------------------------------- |
| `GET /api/trilhas?situacao=`                                | `trilha:ler`       | `Trilha[]` (no máximo 20: o limite por unidade)                   |
| `GET /api/trilhas/{id}`                                     | `trilha:ler`       | `Trilha` (404 se de outra unidade)                                |
| `POST /api/trilhas`                                         | `trilha:criar`     | `201 Trilha` (sem etapas)                                         |
| `PATCH /api/trilhas/{id}`                                   | `trilha:editar`    | `Trilha` (409 se arquivada)                                       |
| `POST /api/trilhas/{id}/arquivar`                           | `trilha:editar`    | `Trilha` (idempotente)                                            |
| `POST /api/trilhas/{id}/desarquivar`                        | `trilha:editar`    | `Trilha` (idempotente)                                            |
| `POST /api/trilhas/{id}/etapas`                             | `trilha:editar`    | `Trilha` (inclui no fim; 409 se passar de 60)                     |
| `PUT /api/trilhas/{id}/etapas/{etapaId}`                    | `trilha:editar`    | `Trilha` (substitui o conteúdo da etapa)                          |
| `POST /api/trilhas/{id}/etapas/{etapaId}/mover`             | `trilha:editar`    | `Trilha`                                                          |
| `POST /api/trilhas/{id}/etapas/{etapaId}/remover`           | `trilha:editar`    | `Trilha` (os planos já criados não mudam)                         |
| `GET /api/trilhas/planos?consultoraId=&trilhaId=&situacao=` | `trilha:ler`       | `PlanoIndividual[]` (até 200, os mais recentes primeiro)          |
| `GET /api/trilhas/planos/{id}`                              | `trilha:ler`       | `PlanoIndividual` (404 se de outra unidade)                       |
| `POST /api/trilhas/planos`                                  | `trilha:criar`     | `201 PlanoIndividual` (copia as etapas da trilha)                 |
| `PATCH /api/trilhas/planos/{id}`                            | `trilha:editar`    | `PlanoIndividual` (409 se arquivado)                              |
| `POST /api/trilhas/planos/{id}/arquivar`                    | `trilha:editar`    | `PlanoIndividual` (idempotente)                                   |
| `POST /api/trilhas/planos/{id}/desarquivar`                 | `trilha:editar`    | `PlanoIndividual` (409 se a consultora já tem outro em andamento) |
| `POST /api/trilhas/planos/{id}/etapas`                      | `trilha:editar`    | `PlanoIndividual` (etapa só deste plano)                          |
| `PUT /api/trilhas/planos/{id}/etapas/{etapaId}`             | `trilha:editar`    | `PlanoIndividual` (mantém o registro da etapa)                    |
| `POST /api/trilhas/planos/{id}/etapas/{etapaId}/mover`      | `trilha:editar`    | `PlanoIndividual`                                                 |
| `POST /api/trilhas/planos/{id}/etapas/{etapaId}/remover`    | `trilha:editar`    | `PlanoIndividual`                                                 |
| `PUT /api/trilhas/planos/{id}/etapas/{etapaId}/registro`    | `trilha:registrar` | `PlanoIndividual` ("assistiu x executou")                         |

`Trilha` traz `nome`, `descricao`, `etapas` (cada uma com `id`, `tema`, `conteudo`, `tarefa` e `link`),
`planosEmAndamento` e `arquivadoEm`. Corpo da criação: `{ nome, descricao? }`; o `PATCH` aceita os mesmos campos (ao
menos um). O nome é único na unidade, sem diferença de maiúsculas e contando as arquivadas.

Corpo da etapa (incluir e alterar, na trilha e no plano): `{ tema, conteudo?, tarefa?, link? }`. O `link` só aceita
`https://` com domínio, sem usuário e senha. Corpo de mover: `{ posicao }`, de 1 a 60; posição além do fim põe a etapa
por último.

`PlanoIndividual` traz `consultoraId`, `trilhaId`, `nomeDaTrilha` (o nome atual), `objetivo`, `inicio`, `prazo`,
`observacoes`, `etapas` (cada uma com o conteúdo copiado e `assistidoEm`, `executadoEm` e `observacoes`) e
`arquivadoEm`. Corpo da criação: `{ consultoraId, trilhaId, objetivo?, inicio?, prazo?, observacoes? }`; sem
`inicio`, vale hoje no fuso da unidade. O `PATCH` aceita `objetivo`, `inicio`, `prazo` e `observacoes` (ao menos um).
O prazo nunca fica antes do início, também quando só um dos dois muda (400). Na lista, `situacao` é `ativos` (padrão),
`arquivados` ou `todos`.

Corpo do registro: `{ assistidoEm?, executadoEm?, observacoes? }`. Substitui o registro anterior: campo ausente fica
vazio. As datas não podem estar no futuro.

Erros específicos: `TRILHA_NAO_ENCONTRADA` (404), `TRILHA_DUPLICADA` (409), `TRILHA_ARQUIVADA` (409),
`LIMITE_DE_TRILHAS` (409), `LIMITE_DE_ETAPAS` (409), `ETAPA_NAO_ENCONTRADA` (404), `TRILHA_SEM_ETAPAS` (422),
`PLANO_NAO_ENCONTRADO` (404), `PLANO_EM_ANDAMENTO` (409), `PLANO_ARQUIVADO` (409), `DATA_NO_FUTURO` (422).

## Passo a passo

Serviço de execução ([servicos/execucao.md](../servicos/execucao.md#passo-a-passo)). Todas exigem sessão e unidade
ativa. O roteiro é o modelo de etapas; a aplicação é o roteiro aplicado a uma pessoa, com uma tarefa por etapa.
`{etapaId}` é o ID fixo da etapa, que vem em `etapas[].id`.

| Método e rota                                                             | Permissão                           | Resposta                                                   |
| ------------------------------------------------------------------------- | ----------------------------------- | ---------------------------------------------------------- |
| `GET /api/roteiros?situacao=`                                             | `roteiro:ler`                       | `Roteiro[]` (no máximo 30: o limite por unidade)           |
| `GET /api/roteiros/{id}`                                                  | `roteiro:ler`                       | `Roteiro` (404 se de outra unidade)                        |
| `POST /api/roteiros`                                                      | `roteiro:criar`                     | `201 Roteiro` (sem etapas)                                 |
| `PATCH /api/roteiros/{id}`                                                | `roteiro:editar`                    | `Roteiro` (409 se arquivado)                               |
| `POST /api/roteiros/{id}/arquivar`                                        | `roteiro:editar`                    | `Roteiro` (idempotente)                                    |
| `POST /api/roteiros/{id}/desarquivar`                                     | `roteiro:editar`                    | `Roteiro` (idempotente)                                    |
| `POST /api/roteiros/{id}/etapas`                                          | `roteiro:editar`                    | `Roteiro` (inclui no fim; 409 se passar de 30)             |
| `PUT /api/roteiros/{id}/etapas/{etapaId}`                                 | `roteiro:editar`                    | `Roteiro` (as aplicações já feitas não mudam)              |
| `POST /api/roteiros/{id}/etapas/{etapaId}/mover`                          | `roteiro:editar`                    | `Roteiro`                                                  |
| `POST /api/roteiros/{id}/etapas/{etapaId}/remover`                        | `roteiro:editar`                    | `Roteiro`                                                  |
| `POST /api/roteiros/{id}/aplicacoes`                                      | `roteiro:aplicar` e `tarefa:criar`  | `201 AplicacaoDeRoteiro` (uma tarefa por etapa)            |
| `GET /api/roteiros/aplicacoes?estado=&roteiroId=&vinculoTipo=&vinculoId=` | `roteiro:ler`                       | `ResumoDaAplicacao[]` (até 200, as mais recentes primeiro) |
| `GET /api/roteiros/aplicacoes/{id}`                                       | `roteiro:ler` e `tarefa:ler`        | `AplicacaoDeRoteiro` (404 se de outra unidade)             |
| `POST /api/roteiros/aplicacoes/{id}/cancelar`                             | `roteiro:aplicar` e `tarefa:editar` | `AplicacaoDeRoteiro` (409 se já concluída ou cancelada)    |

`Roteiro` traz `nome`, `descricao`, `etapas` (cada uma com `id`, `titulo`, `quemFaz` e `prazoEmDias`),
`aplicacoesAtivas` e `arquivadoEm`. Corpo da criação: `{ nome, descricao? }`; o `PATCH` aceita os mesmos campos (ao
menos um). O nome é único na unidade, sem diferença de maiúsculas e contando os arquivados. Na lista, `situacao` é
`ativos` (padrão), `arquivados` ou `todos`.

Corpo da etapa (incluir e alterar): `{ titulo, quemFaz, prazoEmDias }`. `quemFaz` é `diretora`, `consultora` ou
`as_duas`; `prazoEmDias` vai de 0 ("hoje") a 365 e conta dias corridos a partir do início. Corpo de mover:
`{ posicao }`, de 1 a 30; posição além do fim põe a etapa por último.

Corpo da aplicação: `{ vinculo, inicio? }`. `vinculo` é `{ "tipo": "consultora" | "potencial", "id" }`, ou `null`
para um roteiro da unidade (como o fechamento do mês). Sem `inicio`, vale hoje no fuso da unidade. Roteiro com etapa
da consultora ou das duas só se aplica a uma consultora (422).

`ResumoDaAplicacao` traz `roteiroId`, `nomeDoRoteiro` (o nome atual), `vinculo`, `inicio`, `estado` (`ativa`,
`concluida` ou `cancelada`), `concluidaEm`, `canceladaEm`, `motivoDoCancelamento` e `progresso`
(`{ total, concluidas, vencidas }`). `AplicacaoDeRoteiro` acrescenta `etapas`: as tarefas, na ordem do roteiro. Na
lista, `estado` é `ativa` (padrão) ou `todas`; `vinculoTipo` (`consultora`, `potencial` ou `unidade`) e `vinculoId`
filtram a pessoa (`vinculoId` só com `consultora` ou `potencial`).

Corpo do cancelamento: `{ motivo }`, um de `aplicado_por_engano`, `nao_se_aplica_mais` e
`trocado_por_outro_roteiro`. As etapas em aberto são canceladas; as concluídas ficam.

As etapas são tarefas: andam pelas rotas de [Tarefas](#tarefas). Concluir a última em aberto conclui o passo a passo;
reabrir uma etapa o reabre (409 `APLICACAO_EM_ANDAMENTO` se a pessoa já tiver outro em andamento do mesmo roteiro).

Erros específicos: `ROTEIRO_NAO_ENCONTRADO` (404), `ROTEIRO_DUPLICADO` (409), `ROTEIRO_ARQUIVADO` (409),
`LIMITE_DE_ROTEIROS` (409), `LIMITE_DE_ETAPAS` (409), `ETAPA_NAO_ENCONTRADA` (404), `ROTEIRO_SEM_ETAPAS` (422),
`ROTEIRO_EXIGE_CONSULTORA` (422), `APLICACAO_NAO_ENCONTRADA` (404), `APLICACAO_EM_ANDAMENTO` (409: o roteiro já está
em andamento para a pessoa) e `APLICACAO_ENCERRADA` (409).

## Titulares

Pedidos de titulares ([ADR 0032](../adr/0032-pedidos-de-titulares.md)): a lista e o registro dos pedidos, na
identidade, e a exportação, só leitura. Cada serviço exporta o que é dele, pelo próprio prefixo. A web junta as respostas na
declaração completa.

| Método e rota                                                                       | Permissão           | Resposta               |
| ----------------------------------------------------------------------------------- | ------------------- | ---------------------- |
| `GET /api/titulares/identidade/pedidos`                                             | `titular:ler`       | `PedidoDeTitular[]`    |
| `POST /api/titulares/identidade/pedidos/:id/resposta` (`RegistrarRespostaDoPedido`) | `titular:registrar` | 200, `PedidoDeTitular` |
| `GET /api/titulares/identidade/dados?contaId=` (aceita os mesmos parâmetros)        | `titular:ler`       | `ExportacaoDoServico`  |
| `POST /api/titulares/identidade/pedidos` (`RegistrarPedidoDeTitular`)               | `titular:registrar` | 201, `PedidoDeTitular` |
| `GET /api/titulares/equipe/dados?consultoraId=&potencialId=&clienteId=&contaId=`    | `titular:ler`       | `ExportacaoDoServico`  |
| `GET /api/titulares/execucao/dados?consultoraId=&potencialId=&clienteId=&contaId=`  | `titular:ler`       | `ExportacaoDoServico`  |
| `GET /api/titulares/desenvolvimento/dados?...` (os mesmos parâmetros)               | `titular:ler`       | `ExportacaoDoServico`  |

- **Pedidos:** os da unidade, do mais recente para o mais antigo (até 200), com `cache-control: no-store`. O
  `andamento` traz um item por serviço só nos pedidos que eliminam (eliminação e oposição); nos de acesso vem vazio.
- **Registro do pedido:** o corpo traz o tipo (`acesso`, `eliminacao` ou `oposicao`), os IDs da pessoa (ao menos um)
  e `identidadeConfirmada: true`; nada de nome, contato ou protocolo (campo a mais dá 400). O servidor gera o
  protocolo (`AAAAMMDD-XXXXXX`) e o prazo (15 dias corridos). O de acesso nasce `pronto`; o que elimina nasce
  `em_andamento` e, numa só transação:
  - se veio a conta: apaga os convites da unidade para o e-mail dela e, se ela é só desta unidade, copia o registro de
    acesso das sessões e apaga a conta (login e sessões caem na hora); se também é de outra, só remove o vínculo;
  - publica `titular.eliminacao_pedida` e grava a entrada "aceito" na lista de pedidos atendidos (registro imutável).
    Se o registro imutável não responde, nada acontece e a resposta é 503 com `Retry-After`.

  Erros: `CONTA_INVALIDA` (422, a conta não é desta unidade), `CONTA_PROPRIA` (422, a diretora não elimina a própria
  conta; o pedido de acesso dela é aceito).

- **Resposta do pedido:** grava o dia em que a diretora enviou a resposta à titular. Só no pedido `pronto` (o de
  eliminação fica pronto quando os quatro serviços concluem). Erros: `PEDIDO_NAO_ENCONTRADO` (404, inclusive de outra
  unidade), `PEDIDO_JA_RESPONDIDO` e `PEDIDO_EM_ANDAMENTO` (409), `DATA_ANTES_DO_PEDIDO` e `DATA_NO_FUTURO` (422).
- **Exportação da identidade:** usa só o `contaId`; os outros IDs não acham nada nela. Seções `conta_de_acesso`
  (nome, e-mail, e-mail confirmado, papel e data de entrada na unidade) e `registro_de_acesso` (IP, navegador e
  horários de cada sessão). Sem a senha cifrada nem o token das sessões. Se a conta também é de outra unidade, vêm só
  as sessões que estão nesta. Conta que não é desta unidade: as duas seções vazias. A web acha a conta pelo cadastro
  da consultora (`usuarioId`) quando a diretora não a escolhe.
- **Consulta da exportação:** ao menos um dos IDs da pessoa. ID inválido ou parâmetro desconhecido dá 400. Só a diretora tem
  `titular:ler`; a administradora e a consultora recebem 403.
- **Resposta:** `ExportacaoDoServico` traz `servico`, `geradoEm` e `secoes`, uma por assunto do serviço
  (`ASSUNTOS_POR_SERVICO`), mesmo vazia. Cada registro traz:
  - `id`;
  - `dados`: os campos, em camelCase, sem `unidadeId` e sem quem criou, alterou ou registrou (campos terminados
    em `Por` e `PorNome`, como `registradoPorNome`): o nome e o ID de outra pessoa não precisam chegar à titular;
  - `historico`: as alterações em ordem cronológica, com `operacao`, `ocorridoEm`, `autorPapel` (o papel de
    quem alterou, nunca o nome; vazio no histórico gravado antes do papel existir) e o conteúdo copiado
    (`dadosAnteriores` e `dadosNovos`, com a mesma limpeza).
- **O que cada serviço procura:**
  - equipe: a consultora pelo cadastro ou pela conta ligada a ele, a reativação dela, o potencial pelo cadastro ou
    pela consultora em que ele se converteu, e os contatos do potencial;
  - execução: tarefas e compromissos ligados à consultora ou ao potencial, a ficha da cliente, todos os
    consentimentos de ofertas, concessões e revogações, e as compras da cliente na seção `vendas`: as vendas
    (também as canceladas), os itens, sem o custo unitário, e os recebimentos e estornos (também os removidos);
  - desenvolvimento: registros de curso, com o título do curso, e planos individuais, com o nome da trilha.
- **Outra unidade:** um ID de outra unidade não acha nada, e as seções vêm vazias.
- **Cache:** a resposta sai com `Cache-Control: no-store`, e o servidor não guarda cópia.

## Saúde

`GET /api/saude` e `GET /api/saude/pronto` (sem login; para o orquestrador).
