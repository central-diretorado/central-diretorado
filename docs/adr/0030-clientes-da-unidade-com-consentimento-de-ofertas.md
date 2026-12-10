# 0030 — Clientes da unidade, ficha sem texto livre e consentimento de ofertas só de acréscimo

- Situação: Aceita
- Data: 2026-12-09

## Contexto

A tela 05 do PDF pede "Clientes e vendas": ficha da cliente, vendas, recebimentos, pós-venda 2+2+2, reposição e
indicações. O critério de aceite é "venda atualiza indicadores sem confundir receita com pontos". O usuário dividiu a
tela em três PRs, nesta ordem: a ficha da cliente; as vendas, com catálogo de produtos e recebimentos; o pós-venda, a
reposição e as indicações. Esta decisão cobre o primeiro.

A ficha traz dados pessoais de quem não faz parte da equipe. A proposta de LGPD, que aguarda a aprovação por escrito
da diretora ([lgpd-proposta.md](../seguranca/lgpd-proposta.md)), define:

- D4: a venda usa a execução de contrato, o pós-venda usa o legítimo interesse, e as ofertas usam o consentimento, que
  a controladora precisa provar (art. 8º, § 2º);
- D5: nenhum dado de saúde nem termo que soe como condição, sem campo de texto livre na ficha, e ninguém com menos de
  18 anos;
- D6: a cliente é anonimizada depois de 24 meses sem compra ([ADR 0029](0029-retencao-por-anonimizacao.md)).

O usuário decidiu, em 09/12/2026:

- a cliente é da unidade, e só a diretora e a administradora acessam;
- as listas da ficha usam termos de cosmético, e "Área dos olhos" entra nas necessidades;
- o canal preferido não substitui o consentimento de ofertas;
- o texto do consentimento é um modelo fixo, com o nome que a unidade cadastra uma vez;
- o servidor grava quando e por quem cada concessão e revogação foi registrada, e esse registro não depende de log.

As listas e o texto ficam "a confirmar por escrito com a diretora".

## Decisão

- **Clientes no serviço de execução**, rota `/api/clientes` no gateway, como previa a visão geral. As vendas, que
  vêm depois, ficam no mesmo serviço.
- **A cliente é da unidade.** Permissão `cliente` (`ler`, `criar`, `editar`, `configurar`) para a diretora e a
  administradora; a consultora não vê as clientes.
- **Ficha com opções fechadas e sem texto livre**: nome, telefone, e-mail, tipo de pele (uma opção), necessidades da
  pele e produtos de interesse (várias) e canal preferido (uma). As opções são constantes do contrato, e o banco tem um
  CHECK com a mesma lista. Nenhuma opção indica condição de saúde.
- **18 anos ou mais** é uma confirmação obrigatória no cadastro. O servidor grava quando e quem confirmou (do token),
  sem data de nascimento. As colunas já nascem `NOT NULL`, porque a tabela é nova.
- **Consentimento de ofertas numa tabela só de acréscimo** (`consentimento_de_ofertas`). Cada concessão ou revogação
  é uma linha com:
  - a situação, a data e o canal informados;
  - o texto final aceito, só na concessão;
  - quando e por quem foi registrada, com o ID e o nome de quem registrou.

  A aplicação tem só `SELECT` e `INSERT` nessa tabela. A situação atual é o registro mais recente; sem registro, a
  cliente não aceita ofertas.

- **O servidor monta o texto** com o nome da `configuracao_de_clientes` da unidade. O corpo da requisição nunca traz o
  texto. Sem o nome configurado, a concessão é recusada (409). Mudar o nome não altera os textos já gravados.
- **Regras do registro**: a data nunca fica no futuro (422) nem antes do último registro (422), e registrar a situação
  que já vale é recusado (409). A revogação vale mesmo com a ficha arquivada; a concessão, não.
- **Nada é apagado**: a ficha é arquivada e fica somente leitura até ser desarquivada. A eliminação a pedido da titular
  é o procedimento da [ADR 0029](0029-retencao-por-anonimizacao.md).
- **Troca de consultora**: hoje a cliente é da unidade e não troca de consultora. Se um dia puder trocar, o
  consentimento volta a "não", porque foi dado a outra pessoa.

## Alternativas consideradas

- **Situação do consentimento numa coluna da ficha**, atualizada a cada mudança: a lista ficaria mais simples, mas a
  prova dependeria do histórico de alterações, que é anonimizado junto com o registro e não guarda o texto aceito.
  Duas fontes para a mesma informação também poderiam divergir.
- **Texto do consentimento enviado pela tela**: qualquer texto poderia ser gravado como aceito. Montado pelo servidor,
  o texto gravado é sempre o modelo aprovado.
- **Nome da pessoa logada no texto**: a diretora e a administradora registram pela mesma unidade, e o texto mudaria
  conforme quem registra. O nome fixo da unidade foi a escolha do usuário.
- **Cliente de cada consultora**: exigiria o acesso individual, que ainda não existe, e a regra de troca de
  consultora. Fica para quando o acesso individual for decidido.
- **Campo de observações com aviso**: a D5 tirou o texto livre da ficha. Se ele voltar, o campo leva o aviso "Não
  anote informações de saúde, como alergias, gestação, medicamentos ou condições de pele."

## Consequências

- As listas e o texto do consentimento dependem da aprovação por escrito da diretora
  ([pendências](../requisitos/pendencias.md)). Mudar uma opção é trocar a constante e criar uma migração para o CHECK.
- A prova do consentimento é a própria tabela, guardada enquanto a ficha existir. A rotina de retenção, que ainda vai
  ser construída, apaga esses registros junto com a anonimização da cliente.
- O pós-venda e as listas de transmissão (PR 3) usam o registro mais recente para saber quem aceita ofertas.
- O texto ganha um link para o aviso de privacidade quando o aviso existir; os textos já aceitos não mudam.
