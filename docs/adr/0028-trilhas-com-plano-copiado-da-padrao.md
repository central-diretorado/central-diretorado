# 0028 — Trilhas individuais: trilha padrão cadastrável e plano que copia as etapas

- Situação: Aceita
- Data: 2026-12-08

## Contexto

A tela 10 do PDF pede as trilhas individuais: "trilha de 30 dias (organização, produto, abordagem, demonstração,
fechamento, pós-venda, gestão, continuidade); conteúdo por etapa; assistiu x executou; plano individual de uma
consultora". O critério de aceite é "plano individual sem alterar a trilha padrão". No exemplo do PDF, o plano tem
um objetivo ("qualificação até dezembro").

Em 08/12/2026, o conteúdo ainda não tinha chegado. A Central atual só tem os 8 primeiros dias (tema e tarefa), sem
link oficial, e a diretora ainda vai mandar o conteúdo e os links dos 30 dias ([pendências](../requisitos/pendencias.md)).

O usuário escolheu a "trilha padrão cadastrável": a diretora cadastra os dias (tema, tarefa e link), o plano
individual é uma cópia que pode ser ajustada sem mexer na trilha padrão, e cada dia marca "assistiu" e "executou".

## Decisão

- **Trilhas no serviço de desenvolvimento**, rota `/api/trilhas` no gateway (os planos ficam em
  `/api/trilhas/planos`). Tabelas `trilha` e `plano_individual`.
- **A trilha começa vazia** e é cadastrada pela diretora: nome, descrição e as etapas, em ordem. Cada etapa tem tema,
  conteúdo, tarefa do dia e link opcional. Nada do PDF entra como conteúdo oficial sem a diretora mandar.
- **O plano COPIA as etapas da trilha quando é criado.** Daí em diante, plano e trilha mudam cada um por si: ajustar o
  plano de uma consultora (incluir, alterar, mover ou remover etapa) não muda a trilha, e mudar a trilha não muda os
  planos já criados. É o critério de aceite do PDF.
- **As etapas ficam numa lista JSON na própria linha** (`etapas jsonb`), na ordem da lista. Cada etapa tem um **ID
  fixo**, gerado pelo servidor: editar, mover e remover usam o ID, não a posição, que muda quando a lista muda. Cada
  mudança trava a linha (`select ... for update`) e regrava a lista inteira, então duas mudanças ao mesmo tempo
  acontecem uma depois da outra, e nenhuma se perde. O banco garante que é uma lista com no máximo 60 etapas; a
  forma de cada etapa é validada pelo contrato.
- **"Assistiu x executou" por etapa do plano**: o dia em que a consultora assistiu ao conteúdo, o dia em que fez a
  tarefa e observações. O registro substitui o anterior (`PUT .../registro`), e as datas nunca ficam no futuro. Mudar
  o conteúdo da etapa no plano mantém o registro.
- **Um plano em andamento por consultora** (índice único parcial). Para começar outro, o atual é arquivado. O plano
  guarda a consultora só pelo ID ([ADR 0021](0021-referencias-entre-servicos-por-id.md)), e a FK composta (unidade,
  trilha) impede o plano de apontar para a trilha de outra unidade.
- **Link só `https://`** com domínio e sem usuário e senha no endereço: o link vira `href` na tela.
- **Nada é apagado**: trilha e plano são arquivados. Remover uma etapa tira a etapa da lista, e o histórico de
  alterações (gatilho de auditoria) guarda a lista anterior. Trilha arquivada não gera plano novo; os planos já
  criados continuam.
- **Limites** que deixam as listas com tamanho conhecido, sem paginação: 20 trilhas por unidade (arquivadas
  inclusive), 60 etapas por trilha ou plano e 200 planos por consulta.
- **Permissões** `trilha:ler`, `trilha:criar`, `trilha:editar` e `trilha:registrar`, como nos cursos, para a diretora
  e a administradora. A consultora fica sem acesso até o acesso individual.

## Alternativas consideradas

- **Etapas em tabelas próprias** (`etapa_da_trilha` e `etapa_do_plano`, uma linha por etapa): CHECKs por coluna e
  histórico por etapa. Em troca, a ordem vira uma coluna de posição que precisa ser renumerada a cada inclusão,
  remoção ou mudança de lugar, a cópia para o plano vira um `insert ... select` de várias linhas e cada operação
  mexe em várias linhas. Com até 60 etapas, a lista na própria linha é mais simples e igualmente segura.
- **Plano que aponta para a trilha e guarda só as diferenças**: menos dados repetidos, mas mudar a trilha mudaria os
  planos em andamento, e a tela precisaria juntar trilha e diferenças a cada leitura. Contraria o critério de aceite.
- **Trilha fixa no código com os 30 dias do PDF**: o conteúdo oficial não chegou, e cada unidade pode querer a própria
  trilha. Mudar o conteúdo exigiria um deploy.
- **Etapa achada pela posição na rota (`/etapas/3`)**: mais simples, mas com duas pessoas mexendo na mesma lista, uma
  remoção muda a posição das outras, e a segunda mudança cairia na etapa errada.

## Consequências

- O histórico de alterações de uma trilha ou de um plano mostra a lista inteira antes e depois de cada mudança, não
  só a etapa mudada.
- Quando o conteúdo oficial chegar, a diretora cadastra os dias na trilha. Os planos já criados não recebem o conteúdo
  novo: quem quiser pode ajustar o plano ou arquivá-lo e criar outro.
- A consultora ainda não vê a própria trilha nem marca o próprio progresso. Isso depende do acesso individual
  ([pendências](../requisitos/pendencias.md)); a permissão `trilha:registrar` já separa quem marca de quem edita.
- O serviço continua sem eventos: nenhuma outra parte do sistema precisa saber do progresso por enquanto.
