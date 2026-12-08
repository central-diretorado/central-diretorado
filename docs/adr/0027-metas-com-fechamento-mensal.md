# 0027 — Metas com números lidos na hora e fechamento mensal confirmado, sem cálculo de elegibilidade

- Situação: Aceita
- Data: 2026-12-08

## Contexto

A tela 11 do PDF pede as metas: "pontos, inícios, ativas, A3, qualificação, marcos; histórico mensal; Carro Rosa
(data-alvo 20/06/2027); validar critérios no regulamento antes de automatizar". O critério de aceite é "não
apresentar elegibilidade oficial com dados incompletos".

Em 08/12/2026, os números de que as metas dependem estavam assim:

- **Pontos**: nenhum serviço tem. Vêm do relatório oficial (Em Sintonia), e a importação depende do arquivo que a
  diretora ainda vai mandar ([pendências](../requisitos/pendencias.md)).
- **Inícios do mês**: a equipe já conta (`/api/potenciais/resumo`) e publica `potencial.convertido`.
- **Ativas e A3**: a equipe tem só o status oficial de HOJE de cada consultora. Não há histórico de status por mês.
- **Critérios de carreira** (qualificação, Diretoria, Carro Rosa, qualificação para diretora): a diretora não os
  confirmou e ainda vai mandar o regulamento mais recente.

O serviço de desenvolvimento ainda não usa a mensageria ([ADR 0026](0026-universidade-mk-no-servico-de-desenvolvimento.md)).
A ADR 0026 previa que o serviço passaria a consumir `potencial.convertido` e `reativacao.confirmada` quando as
metas chegassem.

## Decisão

- **Metas no serviço de desenvolvimento**, rota `/api/metas` no gateway. Tabela `mes_de_metas`, com uma linha por
  unidade e mês, e tabela `marco`.
- **Meta mensal editável por indicador** (pontos, inícios, ativas e A3), gravada por `PUT /api/metas/{AAAA-MM}`.
  Vale para qualquer mês, inclusive futuro (planejamento). Mês sem linha volta vazio, sem 404.
- **Números lidos na hora, sem mensageria.** Com o mês atual aberto, a tela de Metas mostra inícios, ativas e A3 dos
  resumos da equipe, os mesmos do painel. O serviço de desenvolvimento não consome eventos nem guarda contadores.
- **Pontos digitados** a partir do relatório oficial, até a importação do Em Sintonia. Pontos realizados só no mês
  atual ou num mês passado.
- **Fechamento do mês confirmado por quem fecha** (`POST /api/metas/{mes}/fechamento`). Ele grava inícios, ativas e
  A3 (obrigatórios) e os pontos (podem ficar sem dado). A tela traz os números de agora preenchidos, e quem fecha
  confere com o relatório oficial e corrige. O histórico mensal são os meses fechados. Mês fechado é somente leitura
  (409 `MES_FECHADO`) até ser reaberto, e reabrir apaga os três números do fechamento (o histórico de alterações
  guarda os anteriores). Mês futuro não fecha (422 `MES_NO_FUTURO`).
- **Mês fechado protegido na própria gravação**: o `insert ... on conflict do update ... where fechado_em is null`
  faz gravar e fechar ao mesmo tempo nunca alterarem um mês já fechado, sem trava prévia.
- **Marcos com critério em texto**: nome, critério ("a validar no regulamento"), data-alvo e o dia em que foi
  alcançado, marcado por quem acompanha. O sistema não calcula elegibilidade. A lista começa vazia, porque nenhuma
  proposta do PDF vira regra sem confirmação. O nome é único na unidade, há no máximo 50 marcos, arquivados inclusive,
  e marco é arquivado, nunca apagado.
- **Painel**: o cartão "Inícios no mês" usa a meta de inícios gravada, quando há. Sem ela, continua com a meta
  interna provisória do PDF. O painel ganha também o cartão "Pontos do mês".
- **Permissões** `meta:ler` e `meta:editar`, para a diretora e a administradora. A consultora fica sem acesso até o
  acesso individual.

## Alternativas consideradas

- **Consumir `potencial.convertido` e `reativacao.confirmada` e contar por mês no desenvolvimento**: guardaria os
  inícios de meses passados sem depender do fechamento. Mas obrigaria o serviço a ter mensageria, caixa de entrada,
  tratamento de duplicatas e eventos fora de ordem já agora. E não resolveria ativas e A3, que não têm evento por mês.
  Fica para quando a importação do Em Sintonia trouxer os números oficiais por mês.
- **Guardar sozinho, todo mês, uma foto dos números (rotina agendada)**: não há agendador no sistema, e a foto
  gravaria o cadastro como está, sem a conferência com o relatório oficial. Isso contraria o critério de aceite.
- **O desenvolvimento perguntar à equipe na hora do fechamento**: criaria chamada direta entre serviços, que a
  arquitetura evita ([ADR 0021](0021-referencias-entre-servicos-por-id.md)), e ainda gravaria número não conferido.
- **Marcos com critério numérico e cálculo de "faltam X pontos"**: seria apresentar elegibilidade com critérios não
  confirmados. Os números do PDF (Qualificação = 10 ativas; Diretoria = 40 ativas e 40.000 pontos; Carro Rosa =
  60.000 pontos por 6 meses) estão marcados como "a validar", e a diretora informou outro (30.000 pontos e 40
  elegíveis para a qualificação para diretora).

## Consequências

- Mês passado que não foi fechado fica sem inícios, ativas e A3 no histórico: o cadastro só tem o status de hoje. A
  tela avisa e incentiva o fechamento.
- Os números do fechamento são os que a pessoa confirmou, que podem diferir do cadastro. É o que o critério de aceite
  pede: o oficial manda.
- Quando a importação do Em Sintonia existir, os pontos e os status por mês podem preencher o fechamento sozinhos. A
  decisão sobre consumir eventos ou importar é revista então, e esta ADR também.
- Os eventos `potencial.convertido` e `reativacao.confirmada` continuam sem consumidor. A tabela de regras previstas
  ([regras-de-negocio.md](../requisitos/regras-de-negocio.md)) registra isso.
- A consultora ainda não vê as próprias metas. Isso depende do acesso individual ([pendências](../requisitos/pendencias.md)).
