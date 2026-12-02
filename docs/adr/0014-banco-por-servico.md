# 0014 — Um banco por serviço

- Situação: Aceita
- Data: 2026-12-01

## Contexto

Microsserviços que compartilham tabelas continuam acoplados (mudar uma coluna quebra outro serviço) e uma
falha em um expõe os dados de todos.

## Decisão

- Cada serviço tem **o próprio banco** (`central_identidade`, `central_equipe`, ...) no mesmo servidor
  PostgreSQL 18, com **dois papéis por serviço**: `<servico>_migrador` (dono, aplica migrações) e
  `<servico>_app` (usado pelo serviço: só DML, sujeito ao RLS). `CONNECT` revogado de `PUBLIC`: um serviço não
  conecta no banco de outro.
- Nenhum serviço lê tabela de outro. Dados de outro domínio chegam:
  - pelo **token de contexto** (quem é o usuário, unidade, papel, nome);
  - por **eventos** (ex.: o serviço de desenvolvimento manterá uma cópia de leitura das consultoras).
- Sem chave estrangeira entre bancos. Ex.: `consultora.unidade_id` não referencia a tabela de unidades (que é
  da identidade); a unidade vem do token assinado. O histórico guarda o **nome** de quem alterou no momento
  da alteração (o serviço não tem a tabela de usuários).
- Migrações por serviço (drizzle-kit), aplicadas pelo papel dono como etapa do deploy.

## Consequências

- Um servidor PostgreSQL basta no início (custo baixo); bancos podem ir para servidores separados depois
  sem mudar código.
- Integridade entre serviços vira responsabilidade dos eventos (consistência eventual).
- Backups e restauração precisam ser testados por banco (pendência de operação).
