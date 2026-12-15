# 0029 — Retenção por anonimização, com registro de exclusões fora do banco

- Situação: Aceita
- Data: 2026-12-09 (atualizada em 2026-12-10: os prazos foram aprovados por escrito pelo diretor)

## Contexto

Os prazos de retenção propostos em 09/12/2026 foram aprovados por escrito em 10/12/2026
([LGPD](../seguranca/lgpd.md#retenção)):

- consultora que saiu: anonimizada 12 meses depois da saída;
- potencial: eliminada depois de 12 meses sem interação;
- cliente: anonimizada depois de 24 meses sem compra;
- conta de acesso: eliminada 12 meses depois de sair da última unidade;
- pedido da titular: anonimização na hora.

A revisão de 09/12/2026 fez três ajustes à proposta:

- a anonimização remove também o código MK, o telefone e o e-mail;
- os logs ficam por no mínimo 6 meses, com a empresa que opera o sistema (Marco Civil da Internet, art. 15);
- restaurar um backup refaz as exclusões feitas depois dele.

Hoje nada disso é possível, por quatro motivos:

- **A aplicação não apaga.** O papel `<serviço>_app` não tem DELETE nas tabelas de negócio, e o histórico de alterações
  é somente acréscimo (`GRANT SELECT, INSERT ON registro_auditoria`). Isso é um controle de segurança e deve continuar.
- **O histórico copia o dado.** O gatilho `registrar_auditoria()` guarda `dados_anteriores` e `dados_novos` em cada
  alteração. Anonimizar uma consultora com um UPDATE grava no histórico uma cópia do que acabou de ser apagado.
- **O dado está espalhado entre os serviços.** Tarefas, agenda, cursos, metas e trilhas guardam o ID da consultora
  ([ADR 0021](0021-referencias-entre-servicos-por-id.md)). Também guardam texto livre, como título, descrição e
  observações, que pode citar a pessoa.
- **O backup desfaz as exclusões.** Um backup de antes da exclusão traz o dado de volta. Se o registro das exclusões
  estiver no mesmo banco, ele também volta ao estado antigo junto com a restauração.

## Decisão

- **Anonimizar em vez de apagar.**
  - **O que sai:** nome, código MK, telefone, e-mail, observações e qualquer texto livre do registro e do que está
    ligado a ele. Em tarefas e compromissos, saem o título, a descrição e o local. No lugar do nome entra um texto
    fixo ("Consultora anonimizada").
  - **O que fica:** o ID, as datas, as etapas e os status, para que os indicadores do passado não mudem e as
    referências por ID continuem válidas.
  - **Quando se elimina a linha:** só nos potenciais e nas contas de acesso, que não sustentam indicadores.
- **Rotina por serviço, fora do processo da aplicação.**
  - Cada serviço com dado pessoal ganha um comando de manutenção, `dist/manutencao/reter.js`. Ele roda uma vez por
    dia, agendado pela plataforma, com o papel `<serviço>_manutencao` (`BANCO_URL_MANUTENCAO`).
  - O papel tem o mínimo necessário:
    - UPDATE nas colunas pessoais;
    - DELETE só nas tabelas em que o prazo elimina;
    - UPDATE só em `dados_anteriores` e `dados_novos` do `registro_auditoria`.
  - O papel da aplicação não muda.
- **O RLS continua valendo.** O papel de manutenção não tem BYPASSRLS. A rotina percorre as unidades uma a uma, com a
  lista vinda da identidade. Cada unidade é tratada numa transação com o mesmo contexto de unidade que a aplicação
  usa, de modo que um erro na rotina não atinge outra unidade. (Atualizado em 15/12/2026: a lista vem de cada
  serviço, e não da identidade; veja o
  [ADR 0032](0032-pedidos-de-titulares.md#lista-de-unidades-da-manutenção-atualização-de-15122026).)
- **Limpar o histórico depois de anonimizar.** Na mesma transação, depois de anonimizar o registro, a rotina apaga o
  conteúdo copiado (`dados_anteriores` e `dados_novos`) de todas as linhas do histórico daquele registro. Isso inclui a
  linha que o próprio gatilho acabou de gravar. Ficam quem fez, quando e qual operação.
- **Propagar por evento.** O serviço dono do cadastro anonimiza e publica, pela caixa de saída e na mesma transação,
  um evento só com o ID: `consultora.anonimizada` ou `potencial.eliminado`. Cada serviço que guarda dado ligado a esse
  ID anonimiza o que é dele e limpa o próprio histórico. O pedido da titular usa o mesmo caminho, com o prazo
  considerado vencido na hora.
- **Registro de exclusões fora dos bancos que ele protege.**
  - **Conteúdo:** cada exclusão grava o serviço, a tabela, o ID, a data e o motivo (prazo, pedido da titular, recusa
    ou oposição), sem nenhum dado pessoal.
  - **Onde fica:** num armazenamento do operador que só aceita acréscimo, com backup próprio e separado dos bancos. O
    lugar exato depende da escolha da plataforma.
  - **Quanto tempo:** cada linha fica pelo tempo da rotação dos backups (30 dias), que é quanto o ID ainda pode levar a
    um dado pessoal num backup. O registro de pedidos de titulares, guardado por 5 anos, é separado.
- **A restauração refaz as exclusões.** Depois de restaurar o banco de um serviço, e antes de ele voltar a receber
  tráfego, rodam duas coisas:
  - as exclusões do registro feitas depois da data do backup;
  - a rotina de retenção.

  Só então o serviço volta ao gateway ([deploy](../guias/deploy.md#backup-e-restauração)).

- **Logs e registros de acesso com o operador.**
  - **Logs da aplicação:** ficam no mínimo 6 meses, com a empresa que opera o sistema. Continuam sem dado pessoal e
    sem IP ([logs](../seguranca/logs.md)).
  - **Registro de acesso do Marco Civil (IP, data e hora):** são as sessões da identidade, que ficam no mínimo 6
    meses depois de expirar e só então saem.

## Alternativas consideradas

- **Apagar as linhas (DELETE) em tudo:** muda os indicadores do passado e deixa IDs sem dono nos outros serviços. Fica
  só para os potenciais e as contas de acesso.
- **Rodar a rotina com o papel da aplicação:** a aplicação ganharia permissão para apagar e para alterar o histórico.
  Uma falha na aplicação poderia destruir dados e apagar o rastro. Recusada: o controle atual vale mais.
- **Papel de manutenção com BYPASSRLS:** é mais simples, mas um erro na rotina atingiria todas as unidades de uma vez.
  Recusada, em favor de percorrer as unidades com o contexto de cada uma.
- **Trocar o nome por um hash (pseudonimização):** dado pseudonimizado continua sendo dado pessoal. Não resolve o
  prazo.
- **Gatilho de auditoria que não copia quando quem altera é o papel de manutenção:** evitaria a cópia nova, mas não
  apagaria as cópias antigas, que também precisam sair. Além disso, o gatilho passaria a ter exceção por papel. Limpar
  depois resolve os dois casos.
- **Registro de exclusões numa tabela do próprio serviço:** volta ao estado antigo junto com o backup restaurado, que é
  justamente o caso que ele precisa cobrir.

## Consequências

- **Em cada serviço com dado pessoal:**
  - uma migração cria o papel `<serviço>_manutencao` com GRANT mínimo;
  - um comando novo;
  - testes que provam que, depois da rotina, nenhum dado pessoal sobra no registro nem no histórico;
  - a verificação de partida (`packages/nucleo/src/banco/verificacao-de-seguranca.ts`) roda também no comando de
    manutenção, que recusa papel com BYPASSRLS e tabela sem RLS forçado como a API já recusa;
  - a mesma verificação passa a conferir que o papel da aplicação continua sem DELETE e sem UPDATE no histórico.
- **Contratos:** entram os eventos `consultora.anonimizada` e `potencial.eliminado` em `packages/contratos`, e os
  consumidores na execução e no desenvolvimento.
- **Identidade:** passa a guardar quando uma conta ficou sem nenhuma unidade, que é o início do prazo dela.
- **Plataforma:** precisa oferecer agendamento de tarefas e um armazenamento só de acréscimo. Isso entra na escolha da
  plataforma.
- **Telas:** um registro anonimizado aparece com o texto fixo e sem contato. As telas precisam tratar esse caso.
- **Ordem:**
  - a exportação e a eliminação a pedido usam a mesma máquina e ficam prontas **antes de importar dados reais**
    (decisão D8);
  - a rotina por prazo precisa estar no ar antes de o primeiro prazo vencer.
- **Risco aceito:** durante até 30 dias, um dado excluído ainda existe nos backups. Os backups seguem os mesmos
  controles de acesso dos bancos.
