# Migrações

Cada serviço com banco tem as suas, em `servicos/<servico>/drizzle/`, geradas pelo **drizzle-kit** a partir
dos `*.schema.ts` e **revisadas no PR como código** (são SQL legível).

## Criar uma migração

```bash
# 1. altere/crie o *.schema.ts e exporte a tabela em src/banco/esquema.ts
npm run banco:gerar-migracao -w @central/equipe -- --name descricao_curta
# 2. o que o drizzle-kit não gera (FORCE RLS, gatilhos, GRANT) vai numa migração manual:
npx drizzle-kit generate --custom --name permissoes_da_tabela_x   # dentro de servicos/equipe
# 3. aplique localmente e rode os testes
npm run banco:migrar
npm test -w @central/equipe
```

Checklist de tabela de negócio nova: `unidade_id uuid not null`, política
`politicaDeIsolamentoPorUnidade('tabela')` + `.enableRLS()` no schema, `FORCE ROW LEVEL SECURITY` e
`GRANT` mínimo na migração manual, gatilho de auditoria se for cadastro. O serviço não sobe se faltar o RLS.

## Aplicar

- Desenvolvimento: `npm run banco:migrar` (compila e aplica nos dois serviços, com o papel dono).
- Produção: etapa do deploy de cada serviço, **antes** da nova versão subir: mesma imagem, comando
  `node dist/banco/migrar.js`, com `BANCO_URL_MIGRACAO` (papel dono). Ver [guias/deploy.md](../guias/deploy.md).

## Regras

- Nunca edite uma migração já aplicada em algum ambiente; crie outra.
- Mudanças que quebram versões antigas (renomear/remover coluna): em duas etapas (adicionar → migrar
  código → remover depois), para deploy sem parada.
- Migração que altera dados de negócio precisa definir `app.unidade_id` (o RLS também vale para o dono).
- Caixa de saída (`nest_outbox`): ao atualizar `@nestjs/outbox`, compare `PostgresOutboxStore.migrationSql()`
  com o que temos e crie migração se o schema dele mudou (o serviço recusa subir com schema desatualizado).
