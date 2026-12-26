# Relatório de 19/12/2026 (modelo visual e pontos a melhorar)

Origem: "Modelo visual e relatório", de 19/12/2026, feito para o gestor de TI. A Parte 1 tem fotos de 8 pontos a
melhorar e da busca global, com a explicação técnica de cada um. A Parte 2 traz os pontos positivos, o que falta
implementar, os complementos e os avisos automáticos de status. Nas fotos, nomes, valores e produtos são fictícios. O
PDF fica fora do repositório. Situação em 26/12/2026.

**Nada daqui vira regra antes da confirmação do diretor.** O que diverge do que já foi decidido, ou deixa dúvida, está
nas [pendências](pendencias.md#relatório-de-19122026). A ordem das fases está no [cronograma](cronograma.md#depois-do-relatório-de-19122026).

## Pontos a melhorar (Parte 1)

| #   | Ponto                                 | O que o relatório pede                                                                                                                                          | O que já existe                                                                                                                                                                                                                  | Fase           |
| --- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| 1   | Tabelas ordenáveis pelo cabeçalho     | Ordenação no servidor, com coluna, sentido e página na URL; índice nas colunas mais usadas                                                                      | Paginação no servidor (`pagina`, `tamanhoPagina`, até 100) e filtros na URL, num formulário GET. A ordem é fixa: consultoras por nome, potenciais pelo próximo contato                                                           | 1              |
| 2   | Filtros com visões salvas e chips     | Conjunto de filtros salvo por usuária no banco, chips removíveis, "limpar tudo" e o filtro na URL, compartilhável por link                                      | O filtro já fica na URL, então o link já abre a lista filtrada. Faltam as visões salvas, os chips e o "limpar tudo"                                                                                                              | 1              |
| 3   | Seleção múltipla e ações em lote      | Marcar várias e agir de uma vez, numa transação só (todas ou nenhuma); cada registro guarda quem fez, quando e o lote                                           | Nada. O histórico de alterações (gatilho `registrar_auditoria`) já grava quem e quando em cada linha alterada, sem o lote                                                                                                        | 1              |
| 4   | Painel comparando com o mês anterior  | Indicadores do mês com o anterior ao lado, série diária para o gráfico e cache curto                                                                            | O painel lê os resumos na hora, só do mês atual. O resumo das vendas e as metas já aceitam qualquer mês. O status oficial guarda só o valor de hoje, e os pontos são um número por mês, digitado                                 | 1              |
| 5   | Metas com ritmo por dia e projeção    | Falta ÷ dias restantes, projeção pela média diária e a parte de cada consultora                                                                                 | Metas do mês, pontos digitados, fechamento e histórico ([ADR 0027](../adr/0027-metas-com-fechamento-mensal.md)). Não há pontos por consultora                                                                                    | 1              |
| 6   | Catálogo com SKU, estoque e preço     | SKU único, categoria, estoque e preço com vigência por data; o estoque baixa na venda e volta no cancelamento                                                   | Catálogo com nome, preço e custo. A venda copia o preço e o custo da hora, então preço novo já não altera venda antiga ([ADR 0031](../adr/0031-vendas-com-catalogo-e-recebimentos.md)). Sem SKU, categoria, estoque nem vigência | Depois         |
| 7   | Cadastro de produto pela nota fiscal  | Importar o XML da NF-e em duas etapas: prévia do que entra, do que atualiza e do que diverge; grava só depois da confirmação; reenviar a mesma nota não duplica | Nada                                                                                                                                                                                                                             | Depois         |
| 8   | Passo a passo: roteiros guiados       | Roteiros com checklist, responsável, prazo e progresso por pessoa                                                                                               | Em andamento: branch `funcionalidade/passo-a-passo-1`, ADR 0035                                                                                                                                                                  | Frente própria |
| —   | Busca global com Ctrl+K (complemento) | Índice único de busca sobre consultoras, clientes, potenciais, produtos e tarefas, com o filtro do papel na consulta; atalhos numa tela                         | Cada lista tem a própria busca (`busca`, até 100 caracteres, sem diferença de maiúsculas) no serviço dela: consultoras, potenciais, reativação, clientes, produtos, tarefas e cursos. Não há busca global                        | 1              |

As fotos 1, 2, 3 e 5 mostram colunas que o sistema não tem: pontos no mês, último pedido e "sem pedido" por
consultora. Esses números viriam do Em Sintonia (pendência "Colunas sem dado por consultora").

## Pontos positivos (Parte 2, seção 1)

O relatório pede para manter como está: painel com cartões clicáveis e "Atenção agora"; a consultora como centro
(tarefas, agenda, reativação, formação e histórico no mesmo perfil); potenciais em funil com retorno e atraso; clientes
com consentimento de ofertas; vendas com vendido, recebido, a receber e lucro separados; venda que não se edita, só se
cancela com motivo; tarefas e agenda; metas de pontos, inícios, ativas e A3 com fechamento do mês; acesso por papel; e
o cuidado com a LGPD no cadastro.

## O que falta implementar (Parte 2, seção 3)

| Item do relatório                                                                                  | O que já existe                                                                                                                       |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Busca global com Ctrl+K e atalhos de teclado                                                       | Fase 1                                                                                                                                |
| Relatórios: funil, reativação, produção, inadimplência e metas                                     | Resumos por tela: funil por etapa, base de reativação, a receber das vendas e histórico das metas. Não há tela de relatórios          |
| Exportação em planilha e PDF                                                                       | Só a exportação dos dados de uma pessoa, no pedido de titular ([ADR 0032](../adr/0032-pedidos-de-titulares.md))                       |
| Financeiro: parcelas, contas a pagar, despesas e fluxo de caixa                                    | Recebimentos em partes, estorno e o "a receber" das vendas                                                                            |
| Importação da base por planilha, sem duplicar                                                      | Pendências "Importação do Em Sintonia" e "Migração da Central atual"; dado real só depois dos itens que bloqueiam a importação (LGPD) |
| Cadastro de produto pela nota fiscal; fotos originais e oficiais                                   | Nada (ponto 7)                                                                                                                        |
| Sincronização automática com o Em Sintonia pelo login de cada consultora                           | Nada. Guardar a senha de outro sistema é decisão nova (pendência "Sincronização pelo login da consultora")                            |
| Agente de IA na Central: captação, mensagens prontas, pós-venda, próxima ação e rotina de produtos | Nada (pendência "Agente de IA e dado de saúde")                                                                                       |
| Comunicação direta da consultora com o diretor, salva no histórico dela                            | Nada. Depende do login da consultora (pendência "Login da consultora")                                                                |
| Dois fatores e registro de quem viu, exportou ou alterou                                           | O histórico de alterações registra quem alterou. O MFA está pendente e bloqueia a importação. Quem viu ou exportou não é registrado   |
| Exportar e excluir os dados pessoais quando a pessoa pedir                                         | Exportação e eliminação nos serviços ([ADR 0032](../adr/0032-pedidos-de-titulares.md)); faltam as telas dos pedidos (5c-2)            |

## Complementos (Parte 2)

| Complemento                                                                          | O que já existe                                                                                                                                                       |
| ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vendeu, anota, e o sistema agenda o 2 + 2 + 2 sozinho                                | Regra confirmada em 05/12/2026; o pós-venda está a fazer                                                                                                              |
| Motivo da compra registrado                                                          | Nada. A ficha da cliente só tem opções fechadas ([ADR 0030](../adr/0030-clientes-da-unidade-com-consentimento-de-ofertas.md)), então o motivo precisaria de uma lista |
| Histórico dos produtos de cada cliente, com as datas de compra, pós-venda e recompra | A ficha da cliente mostra as compras. Pós-venda e recompra não existem                                                                                                |
| Sugestão de produto pelo perfil e pelo histórico                                     | Nada                                                                                                                                                                  |
| Controle das consultoras e do status, integrado ao Em Sintonia                       | Status digitado no cadastro; a importação depende do formato do portal                                                                                                |
| Avisos por SMS, e-mail e WhatsApp em cada momento da consultora                      | Nada (pendência "Avisos às consultoras: canal e base legal")                                                                                                          |
| Meta informada pela consultora, vista pelo diretor no perfil dela                    | Nada. As metas são da unidade; depende do login da consultora                                                                                                         |
| Produto cadastrado pela nota fiscal e atualizado pelo Em Sintonia                    | Nada (ponto 7)                                                                                                                                                        |
| Fotos originais e oficiais dos produtos                                              | Nada                                                                                                                                                                  |
| Treinamento de cada produto, em texto e áudio                                        | Nada. A Universidade MK é de cursos, não de produtos                                                                                                                  |

## Status oficial

O relatório traz a "definição oficial do Em Sintonia" (Caderno Carreira 2026, seção "Status de Atividade"). Ela fica
aqui como fonte. **A regra do sistema continua a de 05/12/2026** ([glossário](glossario.md),
[regras](regras-de-negocio.md)) até o diretor confirmar as diferenças.

| Status  | Relatório de 19/12/2026                         | Hoje (decisão de 05/12/2026)                    |
| ------- | ----------------------------------------------- | ----------------------------------------------- |
| N1      | Nova, iniciação, nenhum pedido                  | Só um código: N (nova)                          |
| N2      | Segundo mês como consultora, sem pedido         | Não existe                                      |
| N3      | Terceiro mês como consultora, sem pedido        | Não existe                                      |
| A1      | Ativa: fez pedido que alcança o desconto        | Mês do pedido; pedido de pelo menos 225 pontos  |
| A2      | Primeiro mês sem pedido, ainda da família Ativa | Primeiro mês depois do pedido; conta como ativa |
| A3      | Segundo mês sem pedido                          | Segundo mês depois do pedido; conta como ativa  |
| P1 a P3 | Terceiro, quarto e quinto mês sem pedido        | Inativa                                         |
| T1 a T7 | Terminada, a partir do sexto mês sem pedido     | T (terminada); falta saber se vem com número    |
| XA      | 12 meses ou mais sem pedido                     | Não existe                                      |

- **Pedido mínimo, pelo relatório:** é o que alcança os 25% de desconto, R$ 530,00 em Seção 1 (a consultora investe
  R$ 397,50 mais o frete). Os pontos são outra conta: 300 pontos para quem está em P voltar a ativa antes do fechamento,
  e 225 pontos é o combo da nova consultora no mês 1. Pela decisão de 05/12, o mínimo é de 225 pontos no mês.
- **A2 e A3 dizem o mesmo nos dois** (o mês do pedido é A1; os dois seguintes, sem pedido, são A2 e A3). "Ativas =
  A1 + A2 + A3" continua valendo.
- **Ressalvas da própria fonte:** não diz o mês de cada T; não diz o status da nova que não fez pedido depois do N3; e
  não tem regra própria de reativação para o XA.
- **No código hoje:** `STATUS_OFICIAIS` (as opções do filtro) tem A1 a A3, P1 a P3, T e N, e
  `REGRA_CONFIRMADA_DA_REATIVACAO` põe P1 a P3 e T na base de reativação. O campo `status_oficial` aceita qualquer
  código de até 10 letras ou números, então N1, T3 e XA já entram como dado; só não aparecem como opção do filtro.

## Avisos automáticos de status (proposta do relatório)

Como o relatório propõe disparar os avisos:

1. **Sincronização:** um job lê o status e os pontos de cada consultora no Em Sintonia (somente leitura, com a
   autorização dela) e grava um retrato com data e hora.
2. **Mudança:** compara o retrato novo com o anterior; se o status mudou, gera um evento com o status anterior, o novo
   e a data.
3. **Regra por transição:** cada transição (A1 para A2, A3 para P1, P3 para T1, N1 para N2...) tem um modelo de
   mensagem aprovado pelo diretor, com o nome, o status, o que ele significa, o pedido mínimo, o prazo do fechamento e
   o próximo passo.
4. **Canais:** SMS, e-mail e WhatsApp, respeitando o canal preferido e o consentimento registrado.
5. **Aprovação:** o agente prepara, o diretor libera; nada sai sem aprovação. Envio, canal, data e resposta ficam no
   histórico da consultora.
6. **Sem duplicar:** um aviso por transição e por mês; se ela fizer pedido e voltar a A1, a sequência zera.
7. **Escalada:** do P1 em diante, e em toda entrada em T, também nasce uma tarefa para o diretor liderar a reativação.

Cada aviso traz: saudação com o nome e o status; o que o status significa; o que acontece no mês seguinte sem pedido;
como voltar (o pedido mínimo, com o modelo anexado); uma pergunta sobre a situação dela; e o canal de resposta dentro
da Central.

O que existe hoje para isso: o status digitado no cadastro, sem histórico; as tarefas, para a escalada; e o histórico
de alterações. Faltam a fonte automática (Em Sintonia), o retrato mensal, os canais de envio (o provedor de e-mail
está pendente; SMS e WhatsApp não foram escolhidos), a base legal dos avisos e o agente.
