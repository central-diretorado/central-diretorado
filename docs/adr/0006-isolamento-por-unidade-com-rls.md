# 0006 — Isolamento por unidade com RLS do PostgreSQL

- Situação: Aceita
- Data: 2026-12-01

## Contexto

O sistema atende várias unidades (diretorados). Ver ou alterar dados de outra unidade seria o vazamento
mais grave possível (OWASP A01, controle de acesso). Depender só de cada consulta lembrar o
`where unidade_id = ...` é frágil: basta um esquecimento.

## Decisão

Duas camadas independentes:

1. **No código**: toda consulta filtra por `unidade_id` do contexto autenticado (nunca de dado do cliente).
2. **No banco (Row-Level Security)**: toda tabela de negócio tem `unidade_id`, RLS **ligado e forçado** e a
   política `unidade_id = current_setting('app.unidade_id')`. O serviço abre uma transação por operação
   (`Banco.naUnidade`) e grava a unidade com `set_config(..., true)` — escopo de **transação**, que some no
   commit e não vaza para a próxima requisição que reusar a conexão do pool.

Sem a variável definida, a comparação dá `NULL` e **nenhuma linha aparece** (falha fechada); gravação com
outra unidade é recusada (`WITH CHECK`).

Reforços:

- O serviço conecta com papel **sem** `SUPERUSER`/`BYPASSRLS` e que não é dono das tabelas; a verificação
  de partida (`verificarSegurancaDoBanco`) **impede o serviço de subir** se isso falhar ou se existir tabela
  com `unidade_id` sem RLS ligado e forçado. Ver [dados/papeis-do-banco.md](../dados/papeis-do-banco.md).
- Chaves estrangeiras compostas `(unidade_id, id)`: um registro não consegue apontar para outro de outra
  unidade nem por erro de código.
- Recurso de outra unidade responde **404** (como se não existisse), não 403, para não confirmar que o ID existe.

## Alternativas consideradas

- Banco/schema por unidade: isolamento forte, mas operação e migrações multiplicadas pelo número de unidades.
- Só filtro no código: uma linha esquecida expõe tudo.

## Consequências

- Todo acesso a tabela de negócio passa por `naUnidade` (uma transação curta por operação).
- Migração que altera dados precisa definir `app.unidade_id` (o RLS também vale para o dono, por ser forçado).
- Testes de banco provam o isolamento direto no PostgreSQL (`servicos/equipe/test/banco.e2e-spec.ts`).
