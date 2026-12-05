# 0025 — Reativação confirmada pelo status oficial, com a base configurada pela unidade

- Situação: Aceita
- Data: 2026-12-04

## Contexto

A tela 04 do PDF (Reativação) pede a base elegível ("APN / status oficial"), um plano de ação por consultora, o
controle de resultados e tarefas e agenda "sem criar novo cadastro". O critério de aceite é: **"a reativação deve ser
confirmada pelos dados oficiais, não apenas por uma conversa"**.

Três fatos pesaram na decisão:

- A regra oficial ainda não existe por escrito. Não há definição pública de "APN", e a lista de status oficiais (A1 a
  A3, P1 a P3...) vem de material não oficial ([pendências](../requisitos/pendencias.md)). Desde 02/12/2026, nenhuma
  proposta vira regra no código antes de a diretora confirmar.
- O dado oficial que existe hoje é o `status_oficial` do cadastro da consultora. No futuro, ele também vai chegar pela
  importação do Em Sintonia.
- O código já usava "reativar" com outro sentido: desarquivar o cadastro (`POST /api/consultoras/{id}/reativar` e o
  evento `consultora.reativada`).

## Decisão

- **Base configurada pela unidade.** A tabela `configuracao_reativacao` guarda duas listas: os status que colocam a
  consultora na base e os que confirmam a reativação. As duas começam **vazias**: sem configuração, a base fica vazia e
  nada é confirmado. A sugestão do levantamento (P1 a P3 entram; A1 a A3 confirmam) aparece na tela só como sugestão.
  Um status não pode estar nas duas listas (CHECK no banco e validação no contrato). Alterar a configuração exige uma
  permissão própria (`reativacao:configurar`), porque muda o que os indicadores contam.
- **Só o status oficial confirma.** O acompanhamento (`acompanhamento_reativacao`) vira "reativada" quando o
  `status_oficial` da consultora é gravado com um dos status ativos, **na mesma transação** da gravação, com a data e o
  status que confirmou. Não existe rota para marcar "reativada". Um contato com "pedido confirmado" fica no histórico,
  mas não reativa. Ao salvar a configuração, quem já estava em acompanhamento e com um status que passou a contar como
  ativo é confirmado na hora; sem isso, o acompanhamento ficaria aberto até alguém regravar o mesmo status.
- **Reativado ou encerrado é histórico.** Um gatilho no banco recusa qualquer alteração em acompanhamento que não está
  em andamento; o serviço responde 409 antes. Uma nova tentativa abre outro acompanhamento, e há no máximo um em
  andamento por consultora (índice único parcial).
- **Sem ciclo entre módulos.** A confirmação precisa rodar dentro do cadastro de consultoras, e o funil de potenciais já
  depende do cadastro. Por isso o módulo de reativação lê a tabela `consultora` direto no SQL, como os potenciais fazem
  nos joins, e não importa o módulo de consultoras. O cadastro importa a reativação e chama `ConfirmacaoDeReativacao`;
  a futura importação do Em Sintonia vai chamar o mesmo ponto.
- **Evento próprio**: `reativacao.confirmada`, com ids, status e data, para metas e painel. `consultora.reativada`
  continua sendo o desarquivamento. O nome antigo fica para não quebrar contratos; na tela, o botão passou a se chamar
  "Desarquivar".

## Consequências

- A tela funciona antes da definição oficial sem presumir regra: a unidade escolhe, e a escolha fica no histórico de
  alterações (gatilho de auditoria na configuração).
- Quando a diretora confirmar a regra, basta configurar. Se a regra não couber em "lista de status" (por exemplo, se
  depender de pontos ou de datas), a mudança vem numa nova ADR que substitui esta.
- A confirmação depende de o status oficial estar em dia. Até a importação do Em Sintonia existir, isso é feito à mão,
  no cadastro.
- `reativacao.confirmada` ainda não tem consumidor: vai para a fila de não roteados até o serviço de desenvolvimento
  (metas) existir.
