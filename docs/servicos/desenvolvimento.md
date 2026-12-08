# Serviço: desenvolvimento

Código: `servicos/desenvolvimento`. Porta padrão: 3337. Banco: `central_desenvolvimento`. Área do PDF:
**desenvolvimento** (Universidade MK e metas; em seguida, trilhas individuais).

Só atende requisições com **token de contexto** válido; cada rota exige uma permissão (`@ExigePermissao`). Ainda
**não usa a mensageria**: a Universidade MK não precisa reagir a eventos, as metas leem os números da equipe na hora,
e o painel lê os resumos na hora ([ADR 0026](../adr/0026-universidade-mk-no-servico-de-desenvolvimento.md) e
[ADR 0027](../adr/0027-metas-com-fechamento-mensal.md)).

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

## Histórico de alterações

Mesmo mecanismo da equipe ([servicos/equipe.md](equipe.md#histórico-de-alterações)): o gatilho
`registrar_auditoria` grava cada INSERT/UPDATE/DELETE das tabelas `curso`, `registro_de_curso`, `mes_de_metas` e
`marco` em `registro_auditoria`, na mesma transação, com quem alterou (vindo do token). A aplicação só insere e lê o
histórico, nunca altera nem apaga. Ainda não há rota para ler o histórico; ela entra quando a tela precisar.

## Variáveis de ambiente

Ver [guias/configuracao.md](../guias/configuracao.md#desenvolvimento).
