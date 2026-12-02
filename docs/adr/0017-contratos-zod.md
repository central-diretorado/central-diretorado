# 0017 — Contratos compartilhados com Zod

- Situação: Aceita
- Data: 2026-12-01

## Contexto

API, web e app precisam concordar sobre o formato dos dados. Validar só na API e "torcer" para o cliente
estar certo gera erros; validar regras diferentes em cada ponta gera divergência.

## Decisão

- Schemas **Zod 4** em `@central/contratos`, usados:
  - pelos serviços, na entrada (`@Body({ schema })`, `@Query({ schema })`, `@Param(..., { schema })`) via
    `StandardSchemaValidationPipe`, nativo do NestJS 12;
  - pela web e pelo app, para validar formulários antes de enviar e respostas antes de exibir.
- Entradas com **objeto estrito** (`z.strictObject`): campo desconhecido é **recusado**, o que impede
  atribuição em massa (ex.: enviar `unidadeId` ou `arquivadaEm`).
- Mensagens em português (`z.locales.ptBR`), erro de validação no formato `{ campo, mensagem }` sem ecoar o valor.
- Variáveis de ambiente também são validadas com Zod na partida de cada serviço.

## Consequências

- OpenAPI/Swagger não é gerado hoje (a referência da API é Markdown); pode ser gerado dos schemas
  (`z.toJSONSchema`) se for útil para integrações externas.
- Mudança de contrato aparece em todos os consumidores no mesmo PR (o TypeScript aponta quem quebrou).
