# 0019 — Testes com banco e mensageria reais

- Situação: Aceita
- Data: 2026-12-01

## Contexto

As proteções mais importantes (RLS, papéis do banco, gatilho de auditoria, confirmação do RabbitMQ,
permissões de usuário do broker) só existem de verdade no PostgreSQL e no RabbitMQ. Simulações não as testam.

## Decisão

- **Vitest** em todos os pacotes (padrão do NestJS 12).
- Testes de integração sobem **PostgreSQL 18 e RabbitMQ 4 reais** com Testcontainers, com os mesmos papéis e
  permissões de produção, e aplicam as migrações pelo mesmo código de produção.
- Cada serviço é testado pela **mesma função de montagem usada em produção** (`criarApp`).
- Testes de **recusa** são obrigatórios: 401, 403, 404 de outra unidade, validação, limites, CSRF.
- Suíte **ponta a ponta** (`testes/ponta-a-ponta`) com gateway + identidade + equipe + execução reais em portas reais.
- Testes de invariantes: toda rota declara regra de acesso; lista de rotas públicas travada no teste.

Guia: [guias/testes.md](../guias/testes.md).

## Consequências

- Precisa de Docker para rodar a suíte completa (CI usa o Docker do runner).
- A suíte inteira leva alguns minutos; testes de unidade continuam rápidos.
