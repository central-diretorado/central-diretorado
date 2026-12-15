# Serviço: desenvolvimento

Código: `servicos/desenvolvimento`. Porta padrão: 3337. Banco: `central_desenvolvimento`. Área do PDF:
**desenvolvimento** (Universidade MK, metas e trilhas individuais).

Só atende requisições com **token de contexto** válido; cada rota exige uma permissão (`@ExigePermissao`). Não
publica eventos: a Universidade MK e as trilhas não precisam reagir a eventos, as metas leem os números da equipe na
hora, e o painel lê os resumos na hora
([ADR 0026](../adr/0026-universidade-mk-no-servico-de-desenvolvimento.md),
[ADR 0027](../adr/0027-metas-com-fechamento-mensal.md) e
[ADR 0028](../adr/0028-trilhas-com-plano-copiado-da-padrao.md)). Consome da fila `desenvolvimento.eventos` os
pedidos de eliminação da identidade e só anota a pendência em `anonimizacao_pendente`
([ADR 0032](../adr/0032-pedidos-de-titulares.md); [arquitetura/eventos.md](../arquitetura/eventos.md#consumo)).

## Universidade MK

Tela 09 do PDF: "7 cursos oficiais com categoria (permitir novos); vínculo individual; status (sem registro, não
realizado, concluído) com data e observações; progresso e filtros". Critério de aceite: "marcar curso de uma
consultora não altera as outras".

### Regras

- **Catálogo da unidade**, que começa vazio. Cada curso tem título e categoria.
- **Cursos oficiais**: os 7 do PDF, com a categoria confirmada pela diretora em 05/12/2026 (lista em
  [telas.md](../requisitos/telas.md#o-que-cada-tela-precisa-do-pdf) e `CURSOS_OFICIAIS` nos contratos). Entram quando
  a unidade pede, pelo botão do catálogo, e só os que faltam. Pedir de novo não duplica nada.
- **Cursos novos** ("permitir novos"): mesmo cadastro, com título e categoria.
- **Categorias**: Negócio, Produtos, Carreira, Digital, Liderança e Início. Categoria nova muda o contrato.
- **Título único na unidade**, sem diferença de maiúsculas e contando os arquivados (409 `CURSO_DUPLICADO`). É por
  ele que um curso oficial já presente não entra de novo.
- **Até 100 cursos por unidade**, arquivados inclusive (409 `LIMITE_DE_CURSOS`). Assim o catálogo vem inteiro numa
  resposta.
- **Arquivar** tira o curso do catálogo e preserva os registros. Arquivado é somente leitura (409
  `CURSO_ARQUIVADO`); para mudar, desarquive. Ninguém apaga curso: a aplicação nem tem permissão de DELETE.
- **Registro por consultora** ("vínculo individual"): um por curso e consultora.
  - Status: sem registro, não realizado ou concluído, com observações (até 1000 caracteres).
  - **Sem registro é o padrão**: quem nunca teve o curso marcado está "sem registro", sem que nada seja gravado.
    Por isso toda consultora tem todos os cursos, inclusive as novas e os cursos novos.
  - Marcar de novo **substitui** o registro (as observações também). O histórico de alterações guarda o anterior.
  - **Concluído** leva o dia da conclusão. Sem dia, vale hoje no fuso da unidade; no futuro, recusado com
    `DATA_NO_FUTURO`. Os outros status não têm dia.
  - Marcar uma consultora não muda as outras: cada uma tem o próprio registro.
  - A consultora é guardada só pelo ID ([ADR 0021](../adr/0021-referencias-entre-servicos-por-id.md)). O serviço não
    consulta a equipe: as telas partem da lista de consultoras da equipe.
- **Progresso**:
  - por curso: quantas consultoras concluíram e quantas estão como não realizado. A conta inclui consultoras
    arquivadas que tinham registro;
  - por consultora (perfil): cursos concluídos entre os cursos do catálogo.
- **Resumo**: cursos no catálogo e conclusões com data no mês (o indicador "cursos concluídos" do painel).
- **Alterações simultâneas**: alterar o curso bloqueia a linha; marcar status bloqueia o curso só contra o
  arquivamento, então várias marcações correm juntas. Duas marcações da mesma consultora ao mesmo tempo terminam num
  registro só.
- O banco também garante a coerência: "concluído" se e somente se houver dia; status e categoria conhecidos; um
  registro por curso e consultora; registro sempre de curso da mesma unidade (chave estrangeira composta).

### Telas

- **Universidade MK** (`/universidade`): o catálogo, com filtros por categoria e situação, e quantas consultoras
  concluíram cada curso. Com cursos oficiais faltando, aparece o botão para incluí-los.
- **Curso** (`/universidade/:id`): dados do curso, arquivar e desarquivar, e a lista das consultoras não arquivadas
  com o status de cada uma e o formulário para marcar. O filtro por status vale para a página de 100 consultoras.
- **Perfil da consultora**: seção "Universidade MK" com o progresso dela e o status em cada curso, com a marcação.
  Consultora arquivada fica só para consulta.
- **Painel**: cartão "Cursos concluídos no mês".

### Permissões

| Ação                                        | Permissão         | Diretora | Administrador | Consultora |
| ------------------------------------------- | ----------------- | :------: | :-----------: | :--------: |
| Catálogo, curso, registros, resumo          | `curso:ler`       |    ✓     |       ✓       |     —      |
| Criar curso, incluir os oficiais            | `curso:criar`     |    ✓     |       ✓       |     —      |
| Editar, arquivar e desarquivar curso        | `curso:editar`    |    ✓     |       ✓       |     —      |
| Marcar o status de um curso para consultora | `curso:registrar` |    ✓     |       ✓       |     —      |

A consultora ainda não vê os próprios cursos: depende do acesso individual ([pendências](../requisitos/pendencias.md)).

Rotas: [api/referencia.md](../api/referencia.md#universidade-mk).

### O que falta

- A consultora ver e marcar os próprios cursos, com o acesso individual.
- Link de cada curso na plataforma oficial, se a diretora quiser.
- Universidade MK no app (Expo).

## Metas

Tela 11 do PDF: "pontos, inícios, ativas, A3, qualificação, marcos; histórico mensal; Carro Rosa (data-alvo
20/06/2027); validar critérios no regulamento antes de automatizar". Critério de aceite: "não apresentar
elegibilidade oficial com dados incompletos". Decisões: [ADR 0027](../adr/0027-metas-com-fechamento-mensal.md).

### Regras

- **Sem elegibilidade oficial.** Os critérios de carreira ainda não foram confirmados no regulamento
  ([pendências](../requisitos/pendencias.md)). O sistema não calcula qualificação, Diretoria nem Carro Rosa: as metas
  são números que a unidade define, e os marcos têm o critério em texto.
- **Meta mensal por indicador**: pontos, inícios, ativas (A1 + A2 + A3) e A3.
  - Uma linha por unidade e mês. Mês sem linha está "sem meta" e volta vazio, sem 404.
  - Gravar (`PUT`) substitui tudo: campo ausente fica vazio. O histórico de alterações guarda o anterior.
  - Qualquer mês aceita metas, inclusive o futuro (planejamento).
  - Cada número vai de 0 a 10.000.000 (`MAXIMO_DE_UM_INDICADOR`, que pega erro de digitação).
- **Realizado**:
  - **pontos**: digitados a partir do relatório oficial (Em Sintonia), só no mês atual ou num mês passado
    (422 `MES_NO_FUTURO`). O sistema não calcula pontos;
  - **inícios, ativas e A3**: com o mês atual aberto, a tela mostra os números de agora, lidos nos resumos da equipe
    (os mesmos do painel). Eles só ficam guardados no fechamento.
- **Fechamento do mês** ("histórico mensal"):
  - grava inícios, ativas e A3 (obrigatórios) e os pontos (podem ficar sem dado). A tela traz os números de agora
    preenchidos, e quem fecha confere e corrige pelo relatório oficial;
  - só o mês atual ou um mês passado (422 `MES_NO_FUTURO`);
  - mês fechado é somente leitura (409 `MES_FECHADO`), inclusive para outro fechamento;
  - **reabrir** apaga os três números do fechamento e mantém metas e pontos. O histórico de alterações guarda os
    números anteriores. Reabrir um mês aberto ou vazio não muda nada.
- **Mês passado sem fechamento** fica sem inícios, ativas e A3: o cadastro só tem o status de hoje. A tela avisa.
- **Alterações simultâneas**: a gravação e o fechamento só alteram o mês se ele estiver aberto, na mesma instrução
  (`on conflict ... where fechado_em is null`). Dois fechamentos ao mesmo tempo: um vence e o outro recebe 409.
- **Marcos de carreira** (qualificação, Diretoria, Carro Rosa...):
  - nome, critério em texto, data-alvo, dia em que foi alcançado (nunca no futuro: 422 `DATA_NO_FUTURO`) e
    observações;
  - a lista começa vazia: nenhuma proposta do PDF vira regra sem confirmação;
  - nome único na unidade, sem diferença de maiúsculas e contando os arquivados (409 `MARCO_DUPLICADO`);
  - até 50 marcos por unidade, arquivados inclusive (409 `LIMITE_DE_MARCOS`). Assim a lista vem inteira numa
    resposta;
  - **arquivar** tira o marco da lista. Arquivado é somente leitura (409 `MARCO_ARQUIVADO`); para mudar, desarquive.
- O banco também garante a coerência: fechado se e somente se inícios, ativas e A3 estiverem gravados; números entre
  0 e o teto; o mês é sempre o dia 1; um registro por mês na unidade; um nome de marco por unidade.

### Telas

- **Metas** (`/metas`):
  - o mês atual, com navegação para os meses anteriores e seguintes (`?mes=AAAA-MM`);
  - um cartão por indicador, com realizado / meta, de onde veio o realizado e a porcentagem da meta;
  - o formulário das metas e dos pontos e o fechamento do mês. Com o mês fechado, só a reabertura;
  - os últimos 12 meses (realizado / meta) e os marcos de carreira, com os arquivados à parte.
- **Marco** (`/metas/marcos/:id`) e **Novo marco** (`/metas/marcos/novo`).
- **Painel**: o cartão "Inícios no mês" usa a meta de inícios do mês, quando gravada. Sem ela, continua com a meta
  interna provisória do PDF. O painel ganha também o cartão "Pontos do mês".

### Permissões

| Ação                                                         | Permissão     | Diretora | Administrador | Consultora |
| ------------------------------------------------------------ | ------------- | :------: | :-----------: | :--------: |
| Mês, histórico, marcos                                       | `meta:ler`    |    ✓     |       ✓       |     —      |
| Gravar metas e pontos, fechar e reabrir o mês, cuidar marcos | `meta:editar` |    ✓     |       ✓       |     —      |

A consultora ainda não vê as próprias metas: depende do acesso individual ([pendências](../requisitos/pendencias.md)).

Rotas: [api/referencia.md](../api/referencia.md#metas).

### O que falta

- Pontos e status por mês vindos da importação do Em Sintonia, no lugar da digitação.
- Evolução para Diretoria e Carro Rosa, quando os critérios forem confirmados no regulamento.
- Metas individuais da consultora, com o acesso individual.
- Metas no app (Expo).

## Trilhas individuais

Tela 10 do PDF. Decisões e alternativas: [ADR 0028](../adr/0028-trilhas-com-plano-copiado-da-padrao.md).
Critério de aceite: "plano individual sem alterar a trilha padrão".

### Regras

- **Trilha padrão da unidade**, que começa vazia: nome, descrição e as etapas, em ordem. Cada etapa (um dia) tem
  tema, conteúdo, tarefa do dia e link opcional. O conteúdo oficial dos 30 dias ainda não chegou
  ([pendências](../requisitos/pendencias.md)).
- **Link só `https://`**, com domínio e sem usuário e senha no endereço (o link vira `href` na tela).
- **Etapa com ID fixo**: editar, mover e remover usam o ID, não a posição. Mover para além do fim põe a etapa por
  último. Etapa que não existe na lista: 404 `ETAPA_NAO_ENCONTRADA`.
- **Nome único na unidade**, sem diferença de maiúsculas e contando as arquivadas (409 `TRILHA_DUPLICADA`).
- **Limites**: até 20 trilhas por unidade, arquivadas inclusive (409 `LIMITE_DE_TRILHAS`), e até 60 etapas por trilha
  ou plano (409 `LIMITE_DE_ETAPAS`).
- **Arquivar** tira a trilha da lista. Arquivada é somente leitura (409 `TRILHA_ARQUIVADA`) e não gera plano novo; os
  planos já criados continuam.
- **Plano individual**: nasce de uma trilha com ao menos uma etapa (422 `TRILHA_SEM_ETAPAS`) e **copia** as etapas.
  Daí em diante, ajustar o plano (incluir, alterar, mover ou remover etapa) não muda a trilha, e mudar a trilha não
  muda os planos já criados. Tem objetivo (ex.: "qualificação até dezembro"), início (sem data, hoje no fuso da
  unidade), prazo (no dia do início ou depois) e observações.
- **Um plano em andamento por consultora** (409 `PLANO_EM_ANDAMENTO`). Para começar outro, o atual é arquivado; o
  arquivado só volta se a consultora não tiver outro em andamento. Arquivado é somente leitura (409
  `PLANO_ARQUIVADO`).
- **Assistiu x executou**: em cada etapa do plano, o dia em que a consultora assistiu ao conteúdo, o dia em que fez a
  tarefa e observações. O registro substitui o anterior (campo ausente fica vazio), e as datas nunca ficam no futuro
  (422 `DATA_NO_FUTURO`). Mudar o conteúdo da etapa no plano mantém o registro.
- **A consultora é só um ID** ([ADR 0021](../adr/0021-referencias-entre-servicos-por-id.md)): este serviço não sabe se
  ela existe. A tela parte da lista da equipe.
- **Alterações simultâneas**: cada mudança nas etapas trava a trilha (ou o plano) e regrava a lista inteira, então
  nenhuma se perde. Criar plano trava a trilha, e a cópia é das etapas como estão. O limite de trilhas usa advisory
  lock, e o índice único parcial garante um plano em andamento por consultora também em pedidos simultâneos.
- O banco também garante: etapas são uma lista JSON de até 60 itens, prazo não antes do início, tamanho dos textos,
  nome único na unidade e a FK composta (unidade, trilha), que impede o plano de apontar para a trilha de outra
  unidade.

### Telas

- **Trilhas individuais** (`/trilhas`): os planos em andamento (consultora, trilha, progresso e prazo, com aviso de
  prazo vencido) e as trilhas padrão, com as arquivadas à parte.
- **Trilha** (`/trilhas/:id`) e **Nova trilha** (`/trilhas/nova`): dados, etapas em ordem (subir, descer, remover e
  incluir no fim), os planos em andamento com ela e o atalho para um plano novo. Cada etapa se edita na própria
  página (`/trilhas/:id/etapas/:etapaId`).
- **Novo plano** (`/trilhas/planos/novo`): escolhe a consultora (ativas, até 100, sem quem já tem plano) e a trilha.
  Abre preenchido a partir do perfil da consultora ou da trilha.
- **Plano** (`/trilhas/planos/:id`): resumo com o progresso, as etapas com a situação e os botões "Assistiu hoje" e
  "Executou hoje", a etapa só deste plano e os dados do plano. Cada etapa tem página própria
  (`/trilhas/planos/:id/etapas/:etapaId`), com o registro (datas e observações) e o ajuste do conteúdo.
- **Perfil da consultora**: seção "Trilha individual", com o plano em andamento ou o atalho para criar um.

### Permissões

| Ação                                                         | Permissão          | Diretora | Administrador | Consultora |
| ------------------------------------------------------------ | ------------------ | :------: | :-----------: | :--------: |
| Trilhas, planos e etapas                                     | `trilha:ler`       |    ✓     |       ✓       |     —      |
| Criar trilha e plano                                         | `trilha:criar`     |    ✓     |       ✓       |     —      |
| Mudar trilha e plano (inclui etapas), arquivar e desarquivar | `trilha:editar`    |    ✓     |       ✓       |     —      |
| Registrar "assistiu x executou"                              | `trilha:registrar` |    ✓     |       ✓       |     —      |

A consultora ainda não vê a própria trilha nem marca o próprio progresso: depende do acesso individual
([pendências](../requisitos/pendencias.md)).

Rotas: [api/referencia.md](../api/referencia.md#trilhas-individuais).

### O que falta

- O conteúdo e os links oficiais dos 30 dias, que a diretora vai mandar.
- A consultora ver a própria trilha e marcar o próprio progresso, com o acesso individual.
- Trilhas no app (Expo).

## Histórico de alterações

Mesmo mecanismo da equipe ([servicos/equipe.md](equipe.md#histórico-de-alterações)): o gatilho
`registrar_auditoria` grava cada INSERT/UPDATE/DELETE das tabelas `curso`, `registro_de_curso`, `mes_de_metas`,
`marco`, `trilha` e `plano_individual` em `registro_auditoria`, na mesma transação, com quem alterou (vindo do
token). Nas trilhas e nos planos, o registro guarda a lista de etapas inteira antes e depois. A aplicação só insere e
lê o histórico, nunca altera nem apaga. Ainda não há rota para ler o histórico; ela entra quando a tela precisar.

## Titulares

`GET /api/titulares/desenvolvimento/dados` exporta os dados de uma consultora, só para a diretora
([ADR 0032](../adr/0032-pedidos-de-titulares.md), [API](../api/referencia.md#titulares)). Exporta os registros de
curso, com o título do curso, e os planos individuais, com o nome da trilha, cada um com o histórico de alterações
completo. Metas e marcos são da unidade, não de uma pessoa, e não entram. A rota só lê.

## Variáveis de ambiente

Ver [guias/configuracao.md](../guias/configuracao.md#desenvolvimento).
