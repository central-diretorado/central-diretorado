# 0016 — Pacote de infraestrutura compartilhada sem regra de negócio

- Situação: Aceita
- Data: 2026-12-01

## Contexto

Todos os serviços precisam das mesmas proteções (cabeçalhos, CSRF, limites, erros sem vazamento, logs com
mascaramento, verificação do token, RLS). Copiar esse código em cada serviço faz as proteções divergirem
com o tempo; compartilhar demais cria um "monólito distribuído".

## Decisão

- `@central/nucleo` reúne **só infraestrutura técnica**: `http` (montagem segura do Fastify/Nest), `acesso`
  (token de contexto, guarda, decoradores), `banco` (pool, `naUnidade`, verificação de partida, migração),
  `erros` (Problem Details), `logs`, `saude`, `mensageria` (transporte RabbitMQ), `ambiente` (validação).
- **Nenhuma regra de negócio** no núcleo. Entidades, regras e tabelas ficam no serviço dono.
- `@central/contratos` guarda o que é **combinado** entre serviços e clientes (schemas, tipos, papéis, eventos).

## Consequências

- Mudar o núcleo afeta todos os serviços: PR com revisão de quem cuida de cada serviço e suíte completa.
- Times podem divergir em regras de negócio, mas não nas proteções básicas.
