# Serviço: equipe

Código: `servicos/equipe`. Porta padrão: 3335. Banco: `central_equipe`. Área do PDF: **gestão da equipe**
(consultoras, potenciais e reativação).

Só atende requisições com **token de contexto** válido; cada rota exige uma permissão
(`@ExigePermissao`). Publica eventos no RabbitMQ ([arquitetura/eventos.md](../arquitetura/eventos.md)).

O painel da web lê os resumos de consultoras e de potenciais a cada visita. Se a equipe cair, ele abre com um
aviso no lugar desses indicadores, e o resto do painel continua
([ADR 0021](../adr/0021-referencias-entre-servicos-por-id.md)).

## Consultoras

Tela 02 do PDF: "cadastro único que conecta todas as outras áreas".

### Regras

- **ID interno estável** (UUID v7 gerado pelo banco): mudar nome ou código nunca muda o ID.
- **Código MK** opcional, único **dentro da unidade** (pode repetir em outra unidade). Base da deduplicação
  na importação futura. Formato provisório: 3–20 letras/números, maiúsculas.
- **Status oficial** opcional: código curto vindo do sistema da Mary Kay (ex.: `A3`). Vazio = "A confirmar". A
  diretora confirmou a lista em 05/12/2026 (A1 a A3 ativa, P1 a P3 inativa, T terminada, N nova), mas o campo
  continua aberto: falta saber se a terminada vem com número ("T2").
- **Ativas** = A1 + A2 + A3 (`STATUS_ATIVOS`, em `@central/contratos`). É o que o painel conta e o que a lista
  traz com `status=A1,A2,A3`.
- **Iniciadora**: outra consultora **da mesma unidade** (FK composta) e nunca ela mesma.
- **Arquivar em vez de excluir**: a consultora sai das listas (o padrão é `situacao=ativas`, o cadastro não
  arquivado; não confundir com as ativas do status oficial), mas cadastro, histórico e vínculos permanecem. A
  aplicação nem tem permissão de DELETE nessa tabela.
- Telefone guardado só com dígitos, DDD + número (10 ou 11); e-mail em minúsculas.
- **Ordem da lista**: pelo nome. O cabeçalho da tabela também ordena pelo código MK e pelo status oficial, nos dois
  sentidos, com quem não tem o valor no fim ([lista e ordenação](../api/referencia.md#listas-paginação-e-ordenação)).

### Permissões

| Ação                   | Permissão             | Diretora | Administrador | Consultora |
| ---------------------- | --------------------- | :------: | :-----------: | :--------: |
| Listar, buscar, resumo | `consultora:ler`      |    ✓     |       ✓       |     —      |
| Criar                  | `consultora:criar`    |    ✓     |       ✓       |     —      |
| Editar                 | `consultora:editar`   |    ✓     |       ✓       |     —      |
| Arquivar/reativar      | `consultora:arquivar` |    ✓     |       ✓       |     —      |
| Ver histórico          | `auditoria:ler`       |    ✓     |       ✓       |     —      |

Rotas: [api/referencia.md](../api/referencia.md#consultoras).

## Potenciais

Tela 03 do PDF: "funil de novas consultoras e acompanhamento das abordagens".

### Regras

- **Etapas** (as do PDF): novo contato, abordado, interessado, apresentação, follow-up, início e arquivado.
  Quem desiste é arquivado (uma etapa), nunca apagado, e pode ser reaberto.
- **"Início" só pela conversão** (`POST /api/potenciais/{id}/conversao`). Numa transação só, com o potencial
  bloqueado, a conversão cria a consultora com nome e contato do potencial (ou vincula uma já cadastrada),
  marca o início (encerrando a próxima ação e o retorno pendentes) e grava os eventos. Ou tudo acontece, ou nada: um código MK repetido desfaz a conversão
  inteira. O banco garante que "início" sempre tem consultora e data, e que um convertido não muda de etapa.
- **Convertido é somente leitura**: o início já foi confirmado e contado; mudanças vão para o cadastro da
  consultora. Uma consultora corresponde a no máximo um potencial, para o mesmo início não contar duas vezes.
  Duas conversões simultâneas do mesmo potencial: uma vence e a outra recebe 409.
- **Contatos** (`interacao_potencial`): dia, canal, resposta, interesse e quem registrou (vindo do token).
  Cada contato pode mudar a etapa, a próxima ação e o próximo retorno do potencial. São **somente acréscimo**:
  a aplicação não tem UPDATE nem DELETE nessa tabela. Dia no futuro é recusado; um contato retroativo entra no
  histórico, mas não "volta" a data do último contato.
- **Retorno atrasado**: próximo contato antes de hoje, com o funil em andamento. A lista padrão é ordenada pelo
  próximo contato, então os atrasados aparecem primeiro. O cabeçalho da tabela também ordena pelo nome, pela etapa (na
  ordem do funil, não a do alfabeto) e pelo próximo contato, nos dois sentidos ([lista e ordenação](../api/referencia.md#listas-paginação-e-ordenação)).
- **Hoje e mês no fuso da unidade** (`America/Sao_Paulo` para todas, por enquanto; fuso por unidade está nas
  pendências), calculados no próprio banco: lista, filtro e resumo usam a mesma referência.
- **Resumo**: contatos de hoje (a "abordagem diária" do PDF), inícios do mês (conversões confirmadas no mês),
  retornos atrasados, total em andamento e quantidade por etapa. As metas exibidas (10 contatos por dia e
  10 inícios por mês) são as do PDF e ficam provisórias até o módulo de metas torná-las configuráveis.
- **Quem trouxe** (iniciadora do potencial) vira a iniciadora da consultora na conversão; dá para trocar na hora.
- **Maioridade confirmada no cadastro** (LGPD: menores de 18 anos não entram, [lgpd.md](../seguranca/lgpd.md)). O
  cadastro exige `maioridadeConfirmada: true`; sem ela, 400 com o erro no campo. Não se pede data de nascimento: o
  serviço grava só quando (`maioridade_confirmada_em`) e quem confirmou (`maioridade_confirmada_por`, do token,
  nunca do corpo). A edição não aceita o campo. Cadastros anteriores à regra ficam sem confirmação; as colunas viram
  NOT NULL antes de entrar dado real ([pendências](../requisitos/pendencias.md#lgpd)).

### Permissões

| Ação                                   | Permissão                                      | Diretora | Administrador | Consultora |
| -------------------------------------- | ---------------------------------------------- | :------: | :-----------: | :--------: |
| Listar, buscar, resumo, ver contatos   | `potencial:ler`                                |    ✓     |       ✓       |     —      |
| Cadastrar                              | `potencial:criar`                              |    ✓     |       ✓       |     —      |
| Editar, mudar etapa, registrar contato | `potencial:editar`                             |    ✓     |       ✓       |     —      |
| Confirmar início                       | `potencial:converter` **e** `consultora:criar` |    ✓     |       ✓       |     —      |

A consultora ainda não usa o funil: o escopo do acesso individual depende da definição dos papéis
([pendências](../requisitos/pendencias.md)).

Rotas: [api/referencia.md](../api/referencia.md#potenciais).

## Reativação

Tela 04 do PDF: "recuperação da base de consultoras com foco em APN". Decisão e motivos:
[ADR 0025](../adr/0025-reativacao-confirmada-pelo-status-oficial.md).

### Regras

- **Base configurada pela unidade** (`configuracao_reativacao`): os status oficiais que colocam a consultora na base e
  os que confirmam a reativação. A diretora confirmou a regra em 05/12/2026: P1 a P3 e T entram; A1 a A3 confirmam
  ([pendências](../requisitos/pendencias.md)). Ela vem preenchida no formulário da unidade que ainda não salvou a
  configuração, mas só vale depois de salva: sem configuração salva, a base é vazia e nada é confirmado. Um status não
  pode estar nas duas listas, e cada uma tem até 20 códigos.
- **Base elegível**: consultoras não arquivadas com status oficial entre os da base. Quem está "A confirmar" (sem
  status) nunca entra: o PDF pede para priorizar situações verificadas.
- **Acompanhamento** (o plano de ação): só para quem está na base. Etapas do PDF: contato, retorno, orientação de
  pedido, treinamento e acompanhamento. No máximo um em andamento por consultora; os anteriores ficam como histórico.
  A abertura trava a linha da consultora (`FOR SHARE`): se o status estiver sendo gravado ao mesmo tempo, ela espera
  e decide pelo status novo. Sem isso, o acompanhamento podia ficar aberto para quem acabou de ficar ativa.
- **Contatos** (`interacao_reativacao`): dia, canal, resultado (sem retorno, retornou, pedido confirmado, sem
  interesse), resposta e quem registrou, vindo do token. Somente acréscimo, como no funil; dia no futuro é recusado.
- **A reativação só é confirmada pelo status oficial**: quando o status oficial da consultora é gravado com um dos
  status ativos, o acompanhamento em andamento vira "reativada" na mesma transação, com a data e o status que
  confirmou, e o evento `reativacao.confirmada` vai para a caixa de saída. "Pedido confirmado" num contato não
  reativa. Salvar a configuração também confirma quem já estava com um status que passou a contar como ativo.
- **Encerrar sem reativação** exige motivo. Reativado ou encerrado não muda mais: o serviço responde 409, e o banco
  recusa com um gatilho. Uma nova tentativa abre outro acompanhamento.
- **Indicadores**: base elegível, em contato (acompanhamentos em andamento de consultoras não arquivadas), retornos
  atrasados e reativadas no mês, no fuso da unidade.
- **Ordem da base**: próximo contato mais cedo primeiro, sem acompanhamento no fim. O cabeçalho da tabela também ordena
  pelo nome, pelo status oficial, pelo último contato (em qualquer acompanhamento) e pelo próximo contato, nos dois
  sentidos, com os vazios no fim ([lista e ordenação](../api/referencia.md#listas-paginação-e-ordenação)).
- **Tarefas sem novo cadastro**: a tela do acompanhamento mostra as tarefas da consultora e cria tarefa já vinculada a
  ela (serviço de execução). A agenda entra quando a tela 08 for integrada.
- **Desarquivar não é reativar**: `POST /api/consultoras/{id}/reativar` e o evento `consultora.reativada` continuam
  sendo o desarquivamento do cadastro (nome antigo, mantido para não quebrar contratos). Na tela, o botão se chama
  "Desarquivar".

### Permissões

| Ação                                                              | Permissão               | Diretora | Administrador | Consultora |
| ----------------------------------------------------------------- | ----------------------- | :------: | :-----------: | :--------: |
| Ver base, acompanhamentos, contatos, resumo e configuração        | `reativacao:ler`        |    ✓     |       ✓       |     —      |
| Abrir acompanhamento, editar o plano, registrar contato, encerrar | `reativacao:editar`     |    ✓     |       ✓       |     —      |
| Alterar a configuração (status da base e de confirmação)          | `reativacao:configurar` |    ✓     |       ✓       |     —      |

Rotas: [api/referencia.md](../api/referencia.md#reativação).

## Histórico de alterações

Requisito do PDF: "alterar um nome não pode apagar o histórico".

- Um **gatilho no PostgreSQL** (`registrar_auditoria`) grava cada INSERT/UPDATE/DELETE em
  `registro_auditoria` **na mesma transação**, com os dados antes/depois, o usuário e o **nome** dele no momento
  (vindos do token de contexto via variáveis da transação). Nenhuma alteração escapa por esquecimento.
- **Somente acréscimo**: a aplicação pode inserir e ler, nunca alterar nem apagar.
- Desde a migração 0007, o histórico guarda também o **papel** de quem alterou (`usuario_papel`), que a
  exportação dos dados de uma titular mostra no lugar do nome ([ADR 0032](../adr/0032-pedidos-de-titulares.md)).
  O histórico gravado antes fica com o papel vazio. Na execução e no desenvolvimento, a coluna veio na 0006.
- `GET /api/consultoras/:id/historico` devolve as alterações com os campos que mudaram.
- O cadastro de potenciais, a configuração da reativação e os acompanhamentos de reativação têm o mesmo gatilho. Os
  contatos (do funil e da reativação) não precisam: a tabela deles já é o histórico.
- Retenção: pendente de definição (LGPD), pois o histórico guarda cópias dos dados.

## Titulares

`GET /api/titulares/equipe/dados` exporta os dados de uma pessoa, só para a diretora
([ADR 0032](../adr/0032-pedidos-de-titulares.md), [API](../api/referencia.md#titulares)):

- a consultora, pelo cadastro ou pela conta de acesso ligada a ele;
- a reativação dela, com os contatos;
- o potencial, pelo cadastro ou pela consultora em que ele se converteu;
- os contatos do potencial.

Cada registro vem com o histórico de alterações completo, lido da `registro_auditoria`. Os contatos vêm sem
histórico, porque a tabela deles já é o histórico. A rota só lê: nada é gravado.

## Eventos publicados

`consultora.criada`, `consultora.atualizada`, `consultora.arquivada`, `consultora.reativada` (desarquivamento) — sem
telefone, e-mail ou observações. `potencial.convertido` (início confirmado) leva só ids e datas.
`reativacao.confirmada` leva ids, o status oficial que confirmou e a data. Contrato em
`packages/contratos/src/eventos.ts`.

## Eventos consumidos

Da fila `equipe.eventos`: `titular.eliminacao_pedida`, publicado só pela identidade. O serviço só anota a pendência
em `anonimizacao_pendente`; quem anonimiza é a manutenção ([ADR 0032](../adr/0032-pedidos-de-titulares.md);
[arquitetura/eventos.md](../arquitetura/eventos.md#consumo)).

## Variáveis de ambiente

Ver [guias/configuracao.md](../guias/configuracao.md#equipe).
