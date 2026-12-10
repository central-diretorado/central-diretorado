# 0031 — Vendas com catálogo e recebimentos; correção por cancelamento e indicadores lidos na hora

- Situação: Aceita
- Data: 2026-12-10

## Contexto

A tela 05 do PDF ("Clientes e vendas") foi dividida em três PRs ([ADR 0030](0030-clientes-da-unidade-com-consentimento-de-ofertas.md)).
Esta decisão cobre o segundo: o catálogo de produtos, as vendas, os recebimentos e os indicadores do mês. O critério
de aceite é "venda atualiza indicadores sem confundir receita com pontos".

A venda é dado pessoal da cliente (o histórico de compras). Pela proposta de LGPD, aprovada em 10/12/2026 por quem
dirige a unidade, a base legal é a execução de contrato (D4). A cliente é anonimizada depois de 24 meses sem compra
([ADR 0029](0029-retencao-por-anonimizacao.md)).

O usuário decidiu, em 10/12/2026:

- venda não se edita. Para corrigir, a venda é cancelada com um motivo de uma lista fechada (erro de lançamento,
  devolução ou desistência) e registrada de novo. A nova guarda qual substituiu, e a cancelada mostra qual a
  substituiu;
- na devolução, os recebimentos não são apagados: viram um estorno, com data e valor;
- as vendas canceladas não entram em nenhum indicador;
- a entrega fica fora deste PR: só existe o dia da compra, de onde conta o pós-venda 2+2+2;
- a venda começa na ficha da cliente;
- os indicadores são lidos na hora, sem evento;
- produto e venda têm as mesmas permissões de clientes;
- há um índice por unidade e dia da compra para o resumo do mês.

## Decisão

- **No serviço de execução**, junto com as clientes. As rotas são `/api/produtos` e `/api/vendas` no gateway.
- **Permissões `produto` e `venda`** (`ler`, `criar`, `editar`) para a diretora e a administradora, como `cliente`.
  Se um dia a consultora cadastrar clientes, ela também registra as vendas delas, sempre restrita às próprias clientes.
- **Catálogo da unidade**: nome (único na unidade, sem diferenciar maiúsculas), preço de venda e custo opcional. O
  produto é arquivado, nunca apagado, e sai das vendas novas. Produto não é dado pessoal.
- **Venda**: a cliente, o dia da compra (nunca no futuro) e de 1 a 50 itens do catálogo. Cada item copia o nome, o preço
  e o custo da hora, que podem ser mudados só nessa venda. Mudar o catálogo não altera as vendas já registradas. A
  cliente arquivada não recebe venda nova.
- **Dinheiro em centavos inteiros**, até R$ 1.000.000,00 por valor. As somas usam `bigint` no banco. Total, recebido,
  saldo e situação (a receber, recebida, cancelada) são calculados na leitura, nunca gravados: não há duas fontes para
  o mesmo número.
- **Venda não se edita.** A aplicação tem `UPDATE` só nas colunas do cancelamento (`GRANT UPDATE (colunas)`), e os itens
  são só `SELECT` e `INSERT`. Para corrigir, a venda é cancelada com o motivo. Em "Registrar de novo", a venda nova vem
  preenchida e guarda o `substitui_venda_id`. O banco garante que uma venda não substitui a si mesma (CHECK) e que cada
  cancelada é substituída uma vez só (UNIQUE). O serviço confere que a substituída está cancelada.
- **Recebimentos** (`movimento_da_venda`, só de acréscimo):
  - o pagamento pode vir em partes, nunca acima do que falta (422), e não entra em venda cancelada ou já recebida (409);
  - o registro trava a venda (`SELECT ... FOR UPDATE`), e dois pagamentos ao mesmo tempo não passam do total;
  - o recebimento lançado por engano é **removido**: fica no histórico com quando e por quem, mas deixa de contar. A
    aplicação tem `UPDATE` só nas colunas da remoção, e um CHECK impede remover um estorno.
- **Cancelamento**:
  - sem dinheiro recebido, basta o motivo;
  - com dinheiro recebido e motivo **erro de lançamento**, o cancelamento é recusado (409): os recebimentos são
    removidos antes, porque o dinheiro não existiu;
  - com dinheiro recebido e motivo **devolução** ou **desistência**, o serviço grava um **estorno** do valor recebido,
    no dia informado (obrigatório, nunca no futuro nem antes do último recebimento). A desistência também gera o estorno
    porque, quando há dinheiro recebido, ele volta para a cliente do mesmo jeito.
- **Indicadores lidos na hora** (`GET /api/vendas/resumo?mes=`), sem evento `venda.registrada`:
  - vendido no mês, número de vendas e de clientes atendidas, pelo dia da compra;
  - custo conhecido e lucro bruto. O lucro fica sem cálculo (`null`) se algum item não tem custo;
  - recebido no mês, pelo dia do pagamento, de vendas de qualquer mês;
  - a receber hoje, de todos os meses.

  As vendas canceladas ficam fora de todos. O painel mostra "Vendas do mês (R$)" e "A receber (R$)" separados de
  "Pontos do mês", que vêm do relatório oficial nas Metas: receita não é ponto.

- **Índices** por unidade e dia da compra (`venda_data_idx`) e por unidade e dia do pagamento, para o resumo do mês.

## Alternativas consideradas

- **Editar a venda**: mais simples para quem digita, mas os indicadores de meses fechados mudariam sem rastro, e
  recebimentos já lançados poderiam ficar acima do novo total. Cancelar e registrar de novo deixa as duas versões e o
  motivo.
- **Apagar os recebimentos na devolução**: o caixa do mês do pagamento mudaria depois de fechado, e não ficaria
  registro de que o dinheiro voltou. O estorno guarda o dia e o valor.
- **Total e situação gravados na venda**: leitura mais barata, mas mais um número para manter coerente a cada
  recebimento, remoção e cancelamento. Com o volume de uma unidade, as subconsultas bastam.
- **Evento `venda.registrada` para o painel e as metas**: o painel já lê os resumos na hora
  ([ADR 0021](0021-referencias-entre-servicos-por-id.md)), e os pontos oficiais não vêm das vendas. Um evento só
  faria sentido se outro serviço precisasse guardar o número.
- **Valores em `numeric` com casas decimais**: centavos inteiros evitam arredondamento no JavaScript e cabem em
  `integer` por valor; as somas usam `bigint`.

## Consequências

- Corrigir uma venda dá dois passos (cancelar e registrar de novo). A tela leva de um para o outro e preenche a nova.
- O lucro só aparece com o custo de todos os itens. A tela avisa quantos itens estão sem custo.
- Vendas e recebimentos entram no plano de exportação e eliminação a pedido da titular da
  [ADR 0029](0029-retencao-por-anonimizacao.md). O dia da última compra é o que conta os 24 meses da anonimização.
- O pós-venda 2+2+2 (PR 3) conta a partir do dia da compra. As mensagens de pós-venda não levam ofertas para quem não
  deu o consentimento ([ADR 0030](0030-clientes-da-unidade-com-consentimento-de-ofertas.md)).
- A entrega, se vier, é uma decisão à parte: muda de onde o 2+2+2 conta.
