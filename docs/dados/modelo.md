# Modelo de dados

Um banco por serviço ([ADR 0014](../adr/0014-banco-por-servico.md)). PostgreSQL 18. Datas sempre
`timestamptz`. Fonte da verdade: os arquivos `*.schema.ts` de cada serviço e as migrações em `drizzle/`.

## Identidade

Banco `central_identidade`. Tabelas do Better Auth (schema gerado pelo CLI dele e ajustado para `timestamptz`):

```mermaid
erDiagram
  user ||--o{ session : tem
  user ||--o{ account : tem
  user ||--o{ member : "é membro"
  organization ||--o{ member : tem
  organization ||--o{ invitation : tem
  user ||--o{ invitation : convidou
  user { uuid id PK; text email UK; text name; bool email_verified }
  session { uuid id PK; text token UK; uuid user_id FK; text active_organization_id; timestamptz expires_at }
  account { uuid id PK; uuid user_id FK; text provider_id; text password "hash Argon2id" }
  organization { uuid id PK; text name; text slug UK }
  member { uuid id PK; uuid organization_id FK; uuid user_id FK; text role }
  invitation { uuid id PK; uuid organization_id FK; text email; text role; text status; timestamptz expires_at }
```

Também: `verification` (tokens de uso único, ex.: definir senha) e `rate_limit` (contadores do limite de tentativas).
`organization` = **unidade**.

Pedidos de titulares ([ADR 0032](../adr/0032-pedidos-de-titulares.md)), com RLS e `FORCE` (as tabelas do Better Auth
não têm RLS):

```mermaid
erDiagram
  pedido_de_titular ||--o{ registro_de_acesso : "copiado na eliminação"
  pedido_de_titular {
    uuid id PK "uuidv7()"
    uuid unidade_id "RLS"
    text protocolo UK "AAAAMMDD-XXXXXX"
    text tipo "acesso, eliminacao, oposicao"
    uuid consultora_id "ao menos um dos 4 IDs"
    uuid potencial_id
    uuid cliente_id
    uuid conta_id
    text situacao "em_andamento, pronto, respondido"
    timestamptz recebido_em
    date prazo_em
    uuid registrado_por
    date respondido_em "com respondido_por, ou nenhum"
    uuid respondido_por
  }
  registro_de_acesso {
    uuid id PK "uuidv7()"
    uuid unidade_id "RLS (a do pedido)"
    uuid pedido_id FK
    uuid conta_id
    text endereco_ip
    timestamptz inicio
    timestamptz ultima_atividade
    timestamptz fim
    timestamptz copiado_em
  }
```

- `pedido_de_titular`: só IDs e datas, sem nome, contato nem texto livre. Fica 5 anos. A aplicação não apaga; só a
  situação e a resposta mudam.
- `registro_de_acesso`: as sessões de quem teve a conta apagada a pedido (Marco Civil, art. 15), sem nome nem e-mail.
  A aplicação só insere.
- `nest_outbox.*`: caixa de saída dos eventos (`titular.eliminacao_pedida`).

## Equipe

Banco `central_equipe`.

```mermaid
erDiagram
  consultora ||--o{ consultora : "iniciou (mesma unidade)"
  consultora ||--o{ registro_auditoria : "histórico (gatilho)"
  consultora ||--o{ potencial : "trouxe (iniciadora)"
  consultora ||--o| potencial : "virou (conversão)"
  potencial ||--o{ interacao_potencial : "contatos (só acréscimo)"
  consultora ||--o{ acompanhamento_reativacao : "reativação (um em andamento)"
  acompanhamento_reativacao ||--o{ interacao_reativacao : "contatos (só acréscimo)"
  consultora {
    uuid id PK "uuidv7()"
    uuid unidade_id "RLS"
    text codigo_mk "único por unidade"
    text nome
    text telefone
    text email
    date data_inicio
    uuid iniciadora_id "FK composta (unidade_id, id)"
    text status_oficial "código oficial ou NULL"
    text observacoes
    uuid usuario_id "conta da consultora (futuro)"
    timestamptz arquivada_em
  }
  potencial {
    uuid id PK "uuidv7()"
    uuid unidade_id "RLS"
    text nome
    text etapa "funil; inicio só pela conversão"
    text proxima_acao
    date proximo_contato_em
    date ultimo_contato_em
    uuid iniciadora_id "FK composta"
    uuid consultora_id "FK composta; única por unidade"
    timestamptz convertido_em
    timestamptz maioridade_confirmada_em "18+ confirmado; sem data de nascimento"
    uuid maioridade_confirmada_por "quem confirmou (do token); os dois juntos ou nenhum"
  }
  interacao_potencial {
    uuid id PK
    uuid unidade_id "RLS"
    uuid potencial_id "FK composta"
    date ocorrido_em
    text canal
    text resposta
    text interesse
    text etapa_nova
    uuid registrada_por
    text registrada_por_nome
  }
  configuracao_reativacao {
    uuid id PK "uuidv7()"
    uuid unidade_id "RLS; uma por unidade"
    text[] status_elegiveis "entram na base"
    text[] status_ativos "confirmam; sem status em comum com a outra"
  }
  acompanhamento_reativacao {
    uuid id PK "uuidv7()"
    uuid unidade_id "RLS"
    uuid consultora_id "FK composta; um em andamento"
    text etapa "plano de ação"
    text situacao "em_andamento, reativada ou encerrada"
    text proxima_acao
    date proximo_contato_em
    date ultimo_contato_em
    timestamptz reativada_em "só pelo status oficial"
    text status_confirmado
    timestamptz encerrada_em
    text motivo_do_encerramento
  }
  interacao_reativacao {
    uuid id PK
    uuid unidade_id "RLS"
    uuid acompanhamento_id "FK composta"
    date ocorrido_em
    text canal
    text resultado
    text resposta
    text etapa_nova
    uuid registrada_por
    text registrada_por_nome
  }
  registro_auditoria {
    uuid id PK
    uuid unidade_id "RLS"
    text tabela
    uuid registro_id
    text operacao "INSERT/UPDATE/DELETE"
    uuid usuario_id
    text usuario_nome
    text usuario_papel "papel no momento"
    jsonb dados_anteriores
    jsonb dados_novos
  }
```

- Sem FK para tabelas de outros serviços: a unidade e o usuário vêm do token de contexto assinado.
- Restrições no banco (além da validação na API): tamanho do nome, formato do código MK e do status,
  observações ≤ 2000, iniciadora diferente da própria consultora. No funil: etapas, canais e interesses de uma
  lista fechada, e "início" se e somente se houver consultora e data de conversão.
- `potencial` não tem DELETE para a aplicação (é arquivado); `interacao_potencial` é somente acréscimo
  (sem UPDATE nem DELETE). Migrações 0002 e 0003 da equipe.
- Na reativação: as duas listas da configuração não têm status em comum e têm até 20 códigos cada; "reativada" só
  existe com data e status oficial, e "encerrada" só com data e motivo; no máximo um acompanhamento em andamento por
  consultora (índice único parcial); acompanhamento finalizado não muda mais (gatilho
  `acompanhamento_reativacao_finalizado_imutavel`). Configuração e acompanhamentos não têm DELETE e passam pelo gatilho
  de auditoria; `interacao_reativacao` é somente acréscimo. Migrações 0004 e 0005 da equipe
  ([ADR 0025](../adr/0025-reativacao-confirmada-pelo-status-oficial.md)).
- Schema `nest_outbox` (caixa de saída de eventos e registro de "já processado" do consumo): `messages`,
  `dead_letters`, `inbox`, `migrations`. Execução e desenvolvimento têm o mesmo schema.
- `anonimizacao_pendente` (a mesma tabela em equipe, execução e desenvolvimento, definida em
  `@central/nucleo/banco`): os pedidos de eliminação à espera da manutenção ([ADR 0032](../adr/0032-pedidos-de-titulares.md)).
  Só IDs: o pedido (único), o motivo (`eliminacao` ou `oposicao`) e os cadastros da pessoa, com ao menos um.
  A aplicação só insere; a manutenção lê e apaga. Migrações 0009 e 0010 da equipe, 0010 e 0011 da execução, 0008 e
  0009 do desenvolvimento.

## Execução

Banco `central_execucao`.

```mermaid
erDiagram
  tarefa ||--o{ registro_auditoria : "histórico (gatilho)"
  compromisso ||--o{ registro_auditoria : "histórico (gatilho)"
  tarefa {
    uuid id PK "uuidv7()"
    uuid unidade_id "RLS"
    text titulo "2 a 200"
    text descricao "até 2000"
    text prioridade "alta, media, baixa"
    text estado "pendente, em_andamento, em_espera, concluida, cancelada"
    date prazo
    uuid responsavel_id "pessoa da identidade (sem FK)"
    uuid responsavel_consultora_id "consultora da equipe (sem FK); nunca junto com responsavel_id"
    uuid acompanhante_id "pessoa da identidade (sem FK)"
    text vinculo_tipo "consultora ou potencial"
    uuid vinculo_id "registro da equipe (sem FK)"
    text resultado "só em concluída"
    date concluida_em "se e somente se concluída"
    uuid aplicacao_de_roteiro_id "etapa do passo a passo (FK composta)"
    smallint posicao_no_roteiro "0 a 29; junto com a aplicação"
  }
  compromisso {
    uuid id PK "uuidv7()"
    uuid unidade_id "RLS"
    text titulo "2 a 200"
    text tipo "entrevista_de_inicio, apresentacao, treinamento, retorno, reuniao"
    text estado "agendado, cancelado"
    date data "dia no relógio da unidade"
    time hora_inicio "sem fuso; vazio = sem horário"
    time hora_fim "só com início, depois dele"
    text local "até 200"
    text descricao "até 2000"
    uuid responsavel_id "pessoa da identidade (sem FK)"
    text vinculo_tipo "consultora ou potencial"
    uuid vinculo_id "registro da equipe (sem FK)"
  }
  registro_auditoria {
    uuid id PK
    uuid unidade_id "RLS"
    text tabela
    uuid registro_id
    text operacao "INSERT/UPDATE/DELETE"
    text usuario_papel "papel no momento"
    jsonb dados_anteriores
    jsonb dados_novos
  }
```

- Responsável e vínculo apontam para dados de **outros serviços**: guardados só pelo ID, sem FK, com o nome
  montado na tela ([ADR 0021](../adr/0021-referencias-entre-servicos-por-id.md)). O banco garante o formato:
  tipo de vínculo da lista e tipo e ID sempre juntos.
- Coerência garantida no banco: "concluída" se e somente se houver `concluida_em`; `resultado` só em concluída;
  prioridade e estado de listas fechadas.
- `tarefa` não tem DELETE para a aplicação: quem desiste cancela. Migrações 0000 e 0001 da execução.
- Índices pensados nas consultas da tela: `(unidade_id, estado, prazo)` para a lista e as vencidas,
  `(unidade_id, responsavel_id)` para "minhas" e `(unidade_id, vinculo_tipo, vinculo_id)` para o perfil.
- `compromisso` (agenda) guarda dia e hora do relógio da unidade, sem fuso: `date` e `time(0)`
  ([ADR 0024](../adr/0024-dia-e-hora-no-relogio-da-unidade.md)). O banco garante:
  - término só com início e depois dele (o compromisso não atravessa a meia-noite);
  - tipo e estado de listas fechadas, vínculo completo e tamanho dos textos.
- `compromisso` também não tem DELETE para a aplicação: quem desiste cancela. Índices por período
  `(unidade_id, data, hora_inicio)`, por responsável e por vínculo, cada um com o dia. Migrações 0002 e 0003 da
  execução.

### Clientes

```mermaid
erDiagram
  cliente ||--o{ consentimento_de_ofertas : "concessões e revogações"
  cliente ||--o{ registro_auditoria : "histórico (gatilho)"
  configuracao_de_clientes ||--o{ registro_auditoria : "histórico (gatilho)"
  cliente {
    uuid id PK "uuidv7()"
    uuid unidade_id "RLS"
    text nome "2 a 120"
    text telefone "só dígitos, 10 a 15 no banco; a API aceita 10 ou 11"
    text email "até 254"
    text tipo_de_pele "seca, normal, mista, oleosa"
    text_array necessidades "lista fechada do contrato"
    text_array interesses "lista fechada do contrato"
    text canal_preferido "whatsapp, ligacao, email, presencial"
    timestamptz maioridade_confirmada_em "NOT NULL"
    uuid maioridade_confirmada_por "NOT NULL (do token)"
    timestamptz arquivada_em "vazio = ativa"
  }
  consentimento_de_ofertas {
    uuid id PK "uuidv7()"
    uuid unidade_id "RLS"
    uuid cliente_id FK "mesma unidade (FK composta)"
    boolean consente "concessão ou revogação"
    date data "informada, a partir de 2000"
    text canal "whatsapp, ligacao, email, presencial"
    text texto "só na concessão"
    timestamptz registrado_em
    uuid registrado_por "do token"
    text registrado_por_nome "do token"
  }
  configuracao_de_clientes {
    uuid id PK "uuidv7()"
    uuid unidade_id "RLS, uma por unidade"
    text nome_da_consultora "2 a 120"
  }
```

- A ficha não tem coluna de texto livre nem de saúde (LGPD, D5). As opções são CHECKs com as listas do contrato
  (`<@` nos arrays, com o tamanho limitado ao da lista). Mudar uma opção pede uma migração nova.
- A confirmação de 18 anos ou mais já nasce `NOT NULL`: a tabela é nova e não tem dados antigos.
- `consentimento_de_ofertas` é só de acréscimo: a aplicação tem `SELECT` e `INSERT`, sem `UPDATE` nem `DELETE`. O
  CHECK exige texto na concessão e nenhum texto na revogação. A situação atual é o registro mais recente
  (`registrado_em` e, no empate, o `id`, que é uuidv7). Índice `(unidade_id, cliente_id, registrado_em)`.
- `cliente` e `configuracao_de_clientes` não têm DELETE para a aplicação e têm o gatilho de auditoria. Índice
  `(unidade_id, nome)` para a lista. Migrações 0004 e 0005 da execução
  ([ADR 0030](../adr/0030-clientes-da-unidade-com-consentimento-de-ofertas.md)).

### Vendas

```mermaid
erDiagram
  cliente ||--o{ venda : "compras"
  venda ||--|{ item_da_venda : "1 a 50 itens"
  produto ||--o{ item_da_venda : "do catálogo"
  venda ||--o{ movimento_da_venda : "recebimentos e estornos"
  venda |o--o| venda : "substitui (registrar de novo)"
  produto {
    uuid id PK "uuidv7()"
    uuid unidade_id "RLS"
    text nome "2 a 120, único na unidade (lower)"
    integer preco_em_centavos "0 a 100.000.000"
    integer custo_em_centavos "opcional"
    timestamptz arquivado_em "vazio = ativo"
  }
  venda {
    uuid id PK "uuidv7()"
    uuid unidade_id "RLS"
    uuid cliente_id FK "mesma unidade (FK composta)"
    date data "dia da compra, a partir de 2000"
    uuid substitui_venda_id FK "cancelada que esta substitui; única"
    timestamptz cancelada_em "vazio = vale"
    text motivo_do_cancelamento "erro_de_lancamento, devolucao, desistencia"
    uuid cancelada_por "do token"
    text cancelada_por_nome "do token"
    uuid criado_por "do token"
    text criado_por_nome "do token"
  }
  item_da_venda {
    uuid id PK "uuidv7()"
    uuid unidade_id "RLS"
    uuid venda_id FK "mesma unidade"
    uuid produto_id FK "mesma unidade"
    smallint posicao "0 a 49, única na venda"
    text nome_do_produto "copiado do catálogo"
    integer quantidade "1 a 999"
    integer preco_unitario_em_centavos "da hora"
    integer custo_unitario_em_centavos "da hora, opcional"
  }
  movimento_da_venda {
    uuid id PK "uuidv7()"
    uuid unidade_id "RLS"
    uuid venda_id FK "mesma unidade"
    text tipo "recebimento ou estorno"
    date data "dia do pagamento ou da devolução"
    integer valor_em_centavos "1 a 100.000.000"
    timestamptz registrado_em
    text registrado_por_nome "do token"
    timestamptz removido_em "só recebimento lançado por engano"
    text removido_por_nome "do token"
  }
```

- Total, recebido, saldo e situação não são colunas: são calculados na leitura (somas em `bigint`).
- A venda não se edita: a aplicação tem `UPDATE` só nas colunas do cancelamento (`cancelada_*`,
  `motivo_do_cancelamento` e `atualizado_*`). `item_da_venda` é só `SELECT` e `INSERT`. `movimento_da_venda` tem
  `UPDATE` só em `removido_*`. Nenhuma das quatro tem `DELETE`.
- CHECKs: o cancelamento completo (quando, motivo da lista e quem, ou nada), a venda que não substitui a si mesma, a
  remoção só de recebimento e com quando e quem, e os limites de valor e quantidade.
- Índices: `(unidade_id, data)` na venda, para o resumo do mês; `(unidade_id, cliente_id, data)`, para as compras da
  ficha; `(unidade_id, venda_id)` nos itens e nos movimentos; e `(unidade_id, data)` nos movimentos, para o
  recebido no mês.
- `produto`, `venda` e `movimento_da_venda` têm o gatilho de auditoria. Migrações 0006 e 0007 da execução
  ([ADR 0031](../adr/0031-vendas-com-catalogo-e-recebimentos.md)).

### Passo a passo

Mesmo banco ([ADR 0035](../adr/0035-passo-a-passo-com-etapas-que-viram-tarefas.md)). O roteiro é o modelo; a
aplicação é o roteiro aplicado a uma pessoa, e cada etapa aplicada é uma `tarefa`.

```mermaid
erDiagram
  roteiro ||--o{ aplicacao_de_roteiro : "aplicado"
  aplicacao_de_roteiro ||--|{ tarefa : "uma por etapa"
  roteiro ||--o{ registro_auditoria : "histórico (gatilho)"
  aplicacao_de_roteiro ||--o{ registro_auditoria : "histórico (gatilho)"
  roteiro {
    uuid id PK "uuidv7()"
    uuid unidade_id "RLS"
    text nome "2 a 100; único na unidade, sem diferença de maiúsculas"
    text descricao "até 1000"
    jsonb etapas "lista de até 30: id, titulo, quemFaz, prazoEmDias"
    timestamptz arquivado_em "arquivado não se aplica nem se edita"
  }
  aplicacao_de_roteiro {
    uuid id PK "uuidv7()"
    uuid unidade_id "RLS"
    uuid roteiro_id "FK composta (unidade_id, roteiro_id)"
    text vinculo_tipo "consultora, potencial ou vazio (a unidade)"
    uuid vinculo_id "registro da equipe (sem FK)"
    date inicio "os prazos contam daqui"
    text estado "ativa, concluida, cancelada"
    timestamptz concluida_em "se e somente se concluída"
    timestamptz cancelada_em "se e somente se cancelada"
    text motivo_do_cancelamento "lista fechada; só em cancelada"
    uuid cancelada_por "do token"
  }
```

- As etapas do roteiro ficam numa lista JSON na própria linha, em ordem, cada uma com um ID fixo, como nas trilhas.
  O banco garante que é uma lista com até 30 itens; a forma de cada etapa é validada pelo contrato.
- Uma aplicação ativa por roteiro e por pessoa: índice único parcial `aplicacao_de_roteiro_ativa_un`, com o vínculo
  vazio contado como um valor (a unidade também só tem uma ativa por roteiro).
- A tarefa aponta para a aplicação por FK composta `(unidade_id, aplicacao_de_roteiro_id)`, com a posição da etapa
  (única na aplicação). A aplicação nunca aponta para uma tarefa de outra unidade, nem a tarefa para uma aplicação
  de outra unidade.
- CHECKs: estado, vínculo e motivo de listas fechadas; vínculo completo; "concluída" com `concluida_em`;
  "cancelada" com `cancelada_em`, motivo e quem cancelou; na tarefa, nunca as duas responsáveis.
- O progresso não é coluna: é contado das tarefas a cada leitura.
- A aplicação tem `UPDATE` só nas colunas do andamento e do cancelamento, e a tarefa ganhou `UPDATE` por coluna:
  `aplicacao_de_roteiro_id` e `posicao_no_roteiro` não mudam depois de criadas. Nenhuma das duas tabelas novas tem
  `DELETE`. Migrações 0014 e 0015 da execução.

## Desenvolvimento

Banco `central_desenvolvimento` ([ADR 0026](../adr/0026-universidade-mk-no-servico-de-desenvolvimento.md)).

```mermaid
erDiagram
  curso ||--o{ registro_de_curso : "status por consultora"
  curso ||--o{ registro_auditoria : "histórico (gatilho)"
  registro_de_curso ||--o{ registro_auditoria : "histórico (gatilho)"
  curso {
    uuid id PK "uuidv7()"
    uuid unidade_id "RLS"
    text titulo "2 a 200; único na unidade, sem diferença de maiúsculas"
    text categoria "negocio, produtos, carreira, digital, lideranca, inicio"
    timestamptz arquivado_em "arquivado sai do catálogo"
  }
  registro_de_curso {
    uuid id PK "uuidv7()"
    uuid unidade_id "RLS"
    uuid curso_id FK "mesmo curso e mesma unidade (FK composta)"
    uuid consultora_id "consultora da equipe (sem FK)"
    text status "sem_registro, nao_realizado, concluido"
    date concluido_em "se e somente se concluído"
    text observacoes "até 1000"
  }
  registro_auditoria {
    uuid id PK
    uuid unidade_id "RLS"
    text tabela
    uuid registro_id
    text operacao "INSERT/UPDATE/DELETE"
    text usuario_papel "papel no momento"
    jsonb dados_anteriores
    jsonb dados_novos
  }
```

- Consultora sem linha em `registro_de_curso` está "sem registro" naquele curso: nada é criado de antemão. Um
  registro por curso e consultora (índice único `registro_de_curso_un`); marcar de novo atualiza a mesma linha.
- A consultora é guardada só pelo ID, sem FK: o cadastro é da equipe
  ([ADR 0021](../adr/0021-referencias-entre-servicos-por-id.md)). O curso tem FK composta `(unidade_id, curso_id)`:
  um registro nunca aponta para curso de outra unidade.
- Coerência garantida no banco: "concluído" se e somente se houver `concluido_em`; status e categoria de listas
  fechadas; tamanho do título e das observações.
- `curso` e `registro_de_curso` não têm DELETE para a aplicação: o curso é arquivado, e o registro volta a "sem
  registro". Migrações 0000 e 0001 do desenvolvimento.
- Índices: `(unidade_id, lower(titulo))` único, `(unidade_id, consultora_id)` para o perfil e
  `(unidade_id, status, concluido_em)` para as conclusões do mês.

### Metas

Mesmo banco ([ADR 0027](../adr/0027-metas-com-fechamento-mensal.md)). As duas tabelas têm o histórico de alterações
pelo mesmo gatilho (`registrar_auditoria`).

```mermaid
erDiagram
  mes_de_metas ||--o{ registro_auditoria : "histórico (gatilho)"
  marco ||--o{ registro_auditoria : "histórico (gatilho)"
  mes_de_metas {
    uuid id PK "uuidv7()"
    uuid unidade_id "RLS"
    date mes "sempre o dia 1; único na unidade"
    int meta_pontos "nulo = sem meta"
    int meta_inicios
    int meta_ativas
    int meta_a3
    int pontos "realizado, digitado"
    int inicios "só no mês fechado"
    int ativas "só no mês fechado"
    int a3 "só no mês fechado"
    text observacoes "até 1000"
    timestamptz fechado_em "nulo = aberto"
    uuid fechado_por
  }
  marco {
    uuid id PK "uuidv7()"
    uuid unidade_id "RLS"
    text nome "2 a 100; único na unidade, sem diferença de maiúsculas"
    text criterio "texto; o sistema não calcula elegibilidade"
    date data_alvo
    date alcancado_em
    text observacoes "até 1000"
    timestamptz arquivado_em "arquivado sai da lista"
  }
```

- Mês sem linha está "sem meta": nada é criado de antemão. Um registro por mês na unidade (índice único
  `mes_de_metas_un`); gravar de novo atualiza a mesma linha.
- Coerência garantida no banco: fechado se e somente se `inicios`, `ativas` e `a3` estiverem gravados; números
  entre 0 e 10.000.000; `mes` sempre no dia 1; tamanho dos textos.
- `mes_de_metas` e `marco` não têm DELETE para a aplicação: o mês é reaberto, e o marco é arquivado. Migrações 0002
  e 0003 do desenvolvimento.

### Trilhas individuais

Mesmo banco ([ADR 0028](../adr/0028-trilhas-com-plano-copiado-da-padrao.md)). As duas tabelas têm o histórico de
alterações pelo mesmo gatilho (`registrar_auditoria`).

```mermaid
erDiagram
  trilha ||--o{ plano_individual : "copiada na criação"
  trilha ||--o{ registro_auditoria : "histórico (gatilho)"
  plano_individual ||--o{ registro_auditoria : "histórico (gatilho)"
  trilha {
    uuid id PK "uuidv7()"
    uuid unidade_id "RLS"
    text nome "2 a 100; único na unidade, sem diferença de maiúsculas"
    text descricao "até 1000"
    jsonb etapas "lista de até 60: id, tema, conteudo, tarefa, link"
    timestamptz arquivado_em "arquivada sai da lista e não gera plano"
  }
  plano_individual {
    uuid id PK "uuidv7()"
    uuid unidade_id "RLS"
    uuid consultora_id "da equipe, só o ID (ADR 0021)"
    uuid trilha_id "FK composta (unidade_id, trilha_id)"
    text objetivo "até 200"
    date inicio
    date prazo "nulo ou no dia do início ou depois"
    text observacoes "até 1000"
    jsonb etapas "cópia da trilha + assistido_em, executado_em, observacoes"
    timestamptz arquivado_em "um não arquivado por consultora"
  }
```

- As etapas ficam numa lista JSON na própria linha, em ordem, cada uma com um ID fixo. O banco garante que é uma
  lista com até 60 itens; a forma de cada etapa é validada pelo contrato.
- O plano copia as etapas da trilha quando é criado: daí em diante, um não muda o outro.
- Um plano não arquivado por consultora (índice único parcial `plano_individual_em_andamento_un`).
- `trilha` e `plano_individual` não têm DELETE para a aplicação: os dois são arquivados. Migrações 0004 e 0005 do
  desenvolvimento.

## Convenções

- Tabelas e colunas em português, `snake_case`; tabelas do Better Auth em inglês.
- Toda tabela de negócio: `id` UUID v7, `unidade_id` com RLS, `criado_em`/`atualizado_em` e autoria.
- Exclusão: preferir arquivamento (`arquivada_em`); a aplicação não recebe `DELETE` em tabelas de cadastro.
