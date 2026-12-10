# Papéis do banco (dono x aplicação)

Cada serviço tem **dois papéis** no PostgreSQL. Por quê: menor privilégio e para o RLS valer
([ADR 0006](../adr/0006-isolamento-por-unidade-com-rls.md)).

| Papel                | Quem usa                            | Pode                                                         | Não pode                                                            |
| -------------------- | ----------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------- |
| `<servico>_migrador` | Só o comando de migração (deploy)   | Ser dono do banco; criar/alterar tabelas, funções, políticas | Ser superusuário; ignorar RLS                                       |
| `<servico>_app`      | O serviço em execução (`BANCO_URL`) | Ler/gravar dados conforme os `GRANT` de cada tabela          | DDL; ignorar RLS; ser dono de tabela; apagar histórico ou cadastros |

O serviço **se recusa a subir** se o papel conectado for superusuário, tiver `BYPASSRLS`, for dono de alguma
tabela, ou se existir tabela com `unidade_id` sem RLS ligado e forçado (`verificarSegurancaDoBanco`).

## Criar os papéis (produção)

A infraestrutura cria os papéis com senhas fortes guardadas no cofre de segredos, **antes** da primeira
migração (a migração verifica e para com mensagem clara se o papel de aplicação não existir):

```sql
CREATE ROLE equipe_migrador LOGIN PASSWORD '<segredo>' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE equipe_app      LOGIN PASSWORD '<segredo>' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE DATABASE central_equipe OWNER equipe_migrador;
REVOKE ALL ON DATABASE central_equipe FROM PUBLIC;
GRANT CONNECT ON DATABASE central_equipe TO equipe_app;
```

Em desenvolvimento isso já vem pronto: `infra/postgres/init/01-papeis-e-bancos.sql` (senhas públicas, só local),
para todos os serviços da lista no topo do arquivo. Ele roda sozinho quando o volume do PostgreSQL é criado e é
**idempotente**: num volume que já existe, `npm run infra:atualizar-bancos` cria só o que falta (serviço novo)
sem apagar dados. Serviço novo com banco: acrescente o nome na lista do arquivo.

## Permissões por tabela (hoje)

| Serviço         | Tabela                     | `_app` pode                                                                                |
| --------------- | -------------------------- | ------------------------------------------------------------------------------------------ |
| identidade      | tabelas do Better Auth     | SELECT, INSERT, UPDATE, DELETE                                                             |
| equipe          | `consultora`               | SELECT, INSERT, UPDATE (sem DELETE)                                                        |
| equipe          | `potencial`                | SELECT, INSERT, UPDATE (sem DELETE: quem desiste é arquivado)                              |
| equipe          | `interacao_potencial`      | SELECT, INSERT (somente acréscimo)                                                         |
| equipe          | `registro_auditoria`       | SELECT, INSERT (somente acréscimo)                                                         |
| equipe          | `nest_outbox.*`            | SELECT/INSERT/UPDATE/DELETE em `messages`, `dead_letters`, `inbox`; SELECT em `migrations` |
| execução        | `tarefa`                   | SELECT, INSERT, UPDATE (sem DELETE: quem desiste cancela)                                  |
| execução        | `compromisso`              | SELECT, INSERT, UPDATE (sem DELETE: quem desiste cancela)                                  |
| execução        | `cliente`                  | SELECT, INSERT, UPDATE (sem DELETE: a ficha é arquivada)                                   |
| execução        | `consentimento_de_ofertas` | SELECT, INSERT (somente acréscimo: é a prova do consentimento)                             |
| execução        | `configuracao_de_clientes` | SELECT, INSERT, UPDATE (sem DELETE)                                                        |
| execução        | `produto`                  | SELECT, INSERT, UPDATE (sem DELETE: o produto é arquivado)                                 |
| execução        | `venda`                    | SELECT, INSERT, UPDATE só nas colunas do cancelamento (a venda não se edita)               |
| execução        | `item_da_venda`            | SELECT, INSERT (o item não muda depois do registro)                                        |
| execução        | `movimento_da_venda`       | SELECT, INSERT, UPDATE só em `removido_*` (recebimento lançado por engano)                 |
| execução        | `registro_auditoria`       | SELECT, INSERT (somente acréscimo)                                                         |
| desenvolvimento | `curso`                    | SELECT, INSERT, UPDATE (sem DELETE: o curso é arquivado)                                   |
| desenvolvimento | `registro_de_curso`        | SELECT, INSERT, UPDATE (sem DELETE: volta a "sem registro")                                |
| desenvolvimento | `mes_de_metas`             | SELECT, INSERT, UPDATE (sem DELETE: o mês é reaberto)                                      |
| desenvolvimento | `marco`                    | SELECT, INSERT, UPDATE (sem DELETE: o marco é arquivado)                                   |
| desenvolvimento | `trilha`                   | SELECT, INSERT, UPDATE (sem DELETE: a trilha é arquivada)                                  |
| desenvolvimento | `plano_individual`         | SELECT, INSERT, UPDATE (sem DELETE: o plano é arquivado)                                   |
| desenvolvimento | `registro_auditoria`       | SELECT, INSERT (somente acréscimo)                                                         |

Tabela nova sem `GRANT` fica **inacessível** para o serviço: o erro aparece nos testes (falha segura).
