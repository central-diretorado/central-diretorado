# Modelo de dados

Um banco por serviço ([ADR 0014](../adr/0014-banco-por-servico.md)). PostgreSQL 18. Datas sempre
`timestamptz`. Fonte da verdade: os arquivos `*.schema.ts` de cada serviço e as migrações em `drizzle/`.

## Identidade

Banco `central_identidade`. Tabelas do Better Auth (schema gerado pelo CLI dele e ajustado para `timestamptz`):

```mermaid
erDiagram
  user ||--o{ session : tem
  user ||--o{ account : tem
  user ||--o{ member : "é membro"
  organization ||--o{ member : tem
  organization ||--o{ invitation : tem
  user ||--o{ invitation : convidou
  user { uuid id PK; text email UK; text name; bool email_verified }
  session { uuid id PK; text token UK; uuid user_id FK; text active_organization_id; timestamptz expires_at }
  account { uuid id PK; uuid user_id FK; text provider_id; text password "hash Argon2id" }
  organization { uuid id PK; text name; text slug UK }
  member { uuid id PK; uuid organization_id FK; uuid user_id FK; text role }
  invitation { uuid id PK; uuid organization_id FK; text email; text role; text status; timestamptz expires_at }
```

Também: `verification` (tokens de uso único, ex.: definir senha) e `rate_limit` (contadores do limite de tentativas).
`organization` = **unidade**.

## Equipe

Banco `central_equipe`.

```mermaid
erDiagram
  consultora ||--o{ consultora : "iniciou (mesma unidade)"
  consultora ||--o{ registro_auditoria : "histórico (gatilho)"
  consultora {
    uuid id PK "uuidv7()"
    uuid unidade_id "RLS"
    text codigo_mk "único por unidade"
    text nome
    text telefone
    text email
    date data_inicio
    uuid iniciadora_id "FK composta (unidade_id, id)"
    text status_oficial "código oficial ou NULL"
    text observacoes
    uuid usuario_id "conta da consultora (futuro)"
    timestamptz arquivada_em
  }
  registro_auditoria {
    uuid id PK
    uuid unidade_id "RLS"
    text tabela
    uuid registro_id
    text operacao "INSERT/UPDATE/DELETE"
    uuid usuario_id
    text usuario_nome
    jsonb dados_anteriores
    jsonb dados_novos
  }
```

- Sem FK para tabelas de outros serviços: a unidade e o usuário vêm do token de contexto assinado.
- Restrições no banco (além da validação na API): tamanho do nome, formato do código MK e do status,
  observações ≤ 2000, iniciadora diferente da própria consultora.
- Schema `nest_outbox` (caixa de saída de eventos): `messages`, `dead_letters`, `inbox`, `migrations`.

## Convenções

- Tabelas e colunas em português, `snake_case`; tabelas do Better Auth em inglês.
- Toda tabela de negócio: `id` UUID v7, `unidade_id` com RLS, `criado_em`/`atualizado_em` e autoria.
- Exclusão: preferir arquivamento (`arquivada_em`); a aplicação não recebe `DELETE` em tabelas de cadastro.
