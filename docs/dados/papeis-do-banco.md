# Papéis do banco (dono x aplicação)

Cada serviço tem **dois papéis** no PostgreSQL. Por quê: menor privilégio e para o RLS valer
([ADR 0006](../adr/0006-isolamento-por-unidade-com-rls.md)).

| Papel                | Quem usa                            | Pode                                                         | Não pode                                                            |
| -------------------- | ----------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------- |
| `<servico>_migrador` | Só o comando de migração (deploy)   | Ser dono do banco; criar/alterar tabelas, funções, políticas | Ser superusuário; ignorar RLS                                       |
| `<servico>_app`      | O serviço em execução (`BANCO_URL`) | Ler/gravar dados conforme os `GRANT` de cada tabela          | DDL; ignorar RLS; ser dono de tabela; apagar histórico ou cadastros |

O serviço **se recusa a subir** se o papel conectado for superusuário, tiver `BYPASSRLS`, for dono de alguma
tabela, ou se existir tabela com `unidade_id` sem RLS ligado e forçado (`verificarSegurancaDoBanco`). Também
recusa o papel que pode apagar linhas do histórico de alterações (`registro_auditoria`) ou alterar alguma coluna
dele.

## Papéis da manutenção

Os serviços que guardam dado pessoal têm mais dois papéis, para a rotina de retenção
([ADR 0029](../adr/0029-retencao-por-anonimizacao.md);
[ADR 0032](../adr/0032-pedidos-de-titulares.md#lista-de-unidades-da-manutenção-atualização-de-15122026)):

| Papel                      | Quem usa                                                                     | Pode                                                                                                                                 | Não pode                                               |
| -------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------ |
| `<servico>_manutencao`     | O comando de manutenção (`BANCO_URL_MANUTENCAO`, `dist/manutencao/reter.js`) | Executar `manutencao.unidades_com_dados()`; ler as tabelas que a retenção percorre e ler e apagar `anonimizacao_pendente`, sob o RLS | Ignorar RLS; DDL; ser dono de tabela; apagar histórico |
| `<servico>_lista_unidades` | Ninguém conecta: é só o dono da função que lista as unidades                 | Ler a coluna `unidade_id` dessas tabelas, ignorando o RLS (BYPASSRLS), de dentro da função                                           | Fazer login; ler qualquer outra coluna                 |

- A função `manutencao.unidades_com_dados()` é `SECURITY DEFINER` e devolve só IDs de unidade.
  `REVOKE EXECUTE ... FROM PUBLIC`: só o papel de manutenção a executa.
- O comando de manutenção passa pela mesma verificação de partida da API. A única diferença é que ele pode alterar
  três colunas do histórico: `dados_anteriores` e `dados_novos`, para apagar o conteúdo copiado ao anonimizar, e
  `usuario_nome`, para trocar o autor de uma conta removida por "Conta removida". O GRANT só abre as colunas; o valor
  é do gatilho `registro_auditoria_so_limpeza`, que só aceita NULL nos dados e "Conta removida" no nome, para
  qualquer papel. A verificação de partida recusa o papel que pode alterar o histórico sem esse gatilho ligado
  ([ADR 0032](../adr/0032-pedidos-de-titulares.md#eliminação-na-manutenção-atualização-de-18122026)).
- `anonimizacao_pendente` (pedidos de eliminação à espera da manutenção, ADR 0032): a aplicação só anota (INSERT,
  pelo consumidor de `titular.eliminacao_pedida`); a manutenção lê e apaga a linha depois de anonimizar. A função da
  lista também a percorre, para atender o pedido mesmo que os cadastros da pessoa sejam os últimos dados da unidade.
- Na identidade (migração 0004), a manutenção só apaga o `registro_de_acesso` 6 meses depois do fim da sessão
  (Marco Civil, art. 15). Para o filtro, lê só `unidade_id` e `fim`: o IP, os horários de uso e as tabelas da conta
  ficam fora do alcance dela. A função da lista percorre só o `registro_de_acesso`.
- As permissões de anonimizar (UPDATE nas colunas pessoais, DELETE onde o prazo elimina) entram nas migrações das
  tarefas que as usam. Na equipe, a migração 0012 (eliminação a pedido da titular) dá UPDATE só nas colunas que a
  eliminação limpa, DELETE no potencial e nos contatos dele, INSERT e o UPDATE por coluna no histórico e, na caixa de
  saída, INSERT em `nest_outbox.messages` e leitura e exclusão em `nest_outbox.dead_letters`. A execução (migração 0013)
  e o desenvolvimento (migração 0011) fazem o mesmo. Na execução, o UPDATE nos `*_por_nome` de consentimentos, vendas
  e movimentos é só para trocar o nome da conta removida por "Conta removida", e o gatilho do histórico aceita essa
  troca dentro da cópia (`so_troca_nome_de_conta`). No desenvolvimento, o UPDATE em `etapas` do plano vale para a
  coluna inteira; a regra só esvazia as observações de cada etapa.

## Criar os papéis (produção)

A infraestrutura cria os papéis com senhas fortes guardadas no cofre de segredos, **antes** da primeira
migração (a migração verifica e para com mensagem clara se o papel de aplicação não existir):

```sql
CREATE ROLE equipe_migrador LOGIN PASSWORD '<segredo>' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE equipe_app      LOGIN PASSWORD '<segredo>' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE DATABASE central_equipe OWNER equipe_migrador;
REVOKE ALL ON DATABASE central_equipe FROM PUBLIC;
GRANT CONNECT ON DATABASE central_equipe TO equipe_app;

-- Manutenção (só equipe, execução e desenvolvimento). BYPASSRLS exige superusuário: num PostgreSQL gerenciado,
-- confira se a plataforma permite antes de escolhê-la.
CREATE ROLE equipe_manutencao     LOGIN PASSWORD '<segredo>' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE equipe_lista_unidades NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE BYPASSRLS;
GRANT equipe_lista_unidades TO equipe_migrador WITH INHERIT FALSE, SET TRUE; -- a migração cria a função em nome dele
GRANT CONNECT ON DATABASE central_equipe TO equipe_manutencao;
```

Em desenvolvimento isso já vem pronto: `infra/postgres/init/01-papeis-e-bancos.sql` (senhas públicas, só local),
para todos os serviços da lista no topo do arquivo. Ele roda sozinho quando o volume do PostgreSQL é criado e é
**idempotente**: num volume que já existe, `npm run infra:atualizar-bancos` cria só o que falta (serviço novo)
sem apagar dados. Serviço novo com banco: acrescente o nome na lista do arquivo (e na lista da manutenção, se ele
guardar dado pessoal). Depois de puxar uma mudança que cria papel novo, rode `npm run infra:atualizar-bancos` antes
do `npm run banco:migrar`: a migração para com uma mensagem clara se o papel não existir.

## Permissões por tabela (hoje)

| Serviço         | Tabela                     | `_app` pode                                                                                |
| --------------- | -------------------------- | ------------------------------------------------------------------------------------------ |
| identidade      | tabelas do Better Auth     | SELECT, INSERT, UPDATE, DELETE                                                             |
| identidade      | `pedido_de_titular`        | SELECT, INSERT; UPDATE só em `situacao`, `respondido_em` e `respondido_por` (sem DELETE)   |
| identidade      | `registro_de_acesso`       | INSERT (só copia na eliminação; sem SELECT, UPDATE nem DELETE)                             |
| identidade      | `andamento_do_pedido`      | SELECT, INSERT (a conclusão de um serviço não muda depois; sem UPDATE nem DELETE)          |
| identidade      | `nest_outbox.*`            | SELECT/INSERT/UPDATE/DELETE em `messages`, `dead_letters`, `inbox`; SELECT em `migrations` |
| equipe          | `consultora`               | SELECT, INSERT, UPDATE (sem DELETE)                                                        |
| equipe          | `potencial`                | SELECT, INSERT, UPDATE (sem DELETE: quem desiste é arquivado)                              |
| equipe          | `interacao_potencial`      | SELECT, INSERT (somente acréscimo)                                                         |
| equipe          | `registro_auditoria`       | SELECT, INSERT (somente acréscimo)                                                         |
| equipe          | `nest_outbox.*`            | SELECT/INSERT/UPDATE/DELETE em `messages`, `dead_letters`, `inbox`; SELECT em `migrations` |
| equipe          | `anonimizacao_pendente`    | INSERT (só anota o pedido de eliminação; sem SELECT nem DELETE)                            |
| execução        | `tarefa`                   | SELECT, INSERT, UPDATE por coluna (sem a aplicação e a posição do roteiro; sem DELETE)     |
| execução        | `roteiro`                  | SELECT, INSERT, UPDATE (sem DELETE: o roteiro é arquivado)                                 |
| execução        | `aplicacao_de_roteiro`     | SELECT, INSERT, UPDATE só nas colunas do andamento e do cancelamento (sem DELETE)          |
| execução        | `compromisso`              | SELECT, INSERT, UPDATE (sem DELETE: quem desiste cancela)                                  |
| execução        | `cliente`                  | SELECT, INSERT, UPDATE (sem DELETE: a ficha é arquivada)                                   |
| execução        | `consentimento_de_ofertas` | SELECT, INSERT (somente acréscimo: é a prova do consentimento)                             |
| execução        | `configuracao_de_clientes` | SELECT, INSERT, UPDATE (sem DELETE)                                                        |
| execução        | `produto`                  | SELECT, INSERT, UPDATE (sem DELETE: o produto é arquivado)                                 |
| execução        | `venda`                    | SELECT, INSERT, UPDATE só nas colunas do cancelamento (a venda não se edita)               |
| execução        | `item_da_venda`            | SELECT, INSERT (o item não muda depois do registro)                                        |
| execução        | `movimento_da_venda`       | SELECT, INSERT, UPDATE só em `removido_*` (recebimento lançado por engano)                 |
| execução        | `registro_auditoria`       | SELECT, INSERT (somente acréscimo)                                                         |
| execução        | `nest_outbox.*`            | Como na equipe                                                                             |
| execução        | `anonimizacao_pendente`    | INSERT (como na equipe)                                                                    |
| desenvolvimento | `curso`                    | SELECT, INSERT, UPDATE (sem DELETE: o curso é arquivado)                                   |
| desenvolvimento | `registro_de_curso`        | SELECT, INSERT, UPDATE (sem DELETE: volta a "sem registro")                                |
| desenvolvimento | `mes_de_metas`             | SELECT, INSERT, UPDATE (sem DELETE: o mês é reaberto)                                      |
| desenvolvimento | `marco`                    | SELECT, INSERT, UPDATE (sem DELETE: o marco é arquivado)                                   |
| desenvolvimento | `trilha`                   | SELECT, INSERT, UPDATE (sem DELETE: a trilha é arquivada)                                  |
| desenvolvimento | `plano_individual`         | SELECT, INSERT, UPDATE (sem DELETE: o plano é arquivado)                                   |
| desenvolvimento | `registro_auditoria`       | SELECT, INSERT (somente acréscimo)                                                         |
| desenvolvimento | `nest_outbox.*`            | Como na equipe                                                                             |
| desenvolvimento | `anonimizacao_pendente`    | INSERT (como na equipe)                                                                    |

Tabela nova sem `GRANT` fica **inacessível** para o serviço: o erro aparece nos testes (falha segura).
