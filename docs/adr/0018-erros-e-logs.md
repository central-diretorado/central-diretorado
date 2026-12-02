# 0018 — Erros em Problem Details e logs sem dados pessoais

- Situação: Aceita
- Data: 2026-12-01

## Contexto

Mensagens de erro detalhadas ajudam atacantes (nomes de tabela, SQL, caminhos). Logs com dados pessoais
viram um segundo banco de dados sem controle de acesso (LGPD).

## Decisão

- Toda resposta de erro em **Problem Details** (RFC 9457) com `codigo` estável e `requisicaoId`.
- **5xx sempre genérico** para o cliente; o detalhe vai para o log, identificado pelo `requisicaoId`.
- Erros do PostgreSQL viram 4xx genéricos (duplicidade → 409, formato inválido → 400...) e no log só entram
  **SQLSTATE e nome da restrição** — nunca o SQL nem os parâmetros (que o Drizzle inclui na mensagem).
- Logger nativo do Nest (`ConsoleLogger`): JSON em produção, `redact` de chaves sensíveis (senha, token,
  cookie, authorization...), prefixo com o nome do serviço.
- Log de acesso registra o **modelo da rota** (`/api/consultoras/:id`), não a URL (sem IDs, buscas ou e-mails).
- `x-request-id` gerado no gateway e propagado aos serviços (aceito só se for UUID) para correlacionar logs.
- 401/403 são registrados como evento de segurança (aviso) com o código e o usuário, quando conhecido.

Regras para o time: [seguranca/logs.md](../seguranca/logs.md). Formato de erro: [api/erros.md](../api/erros.md).

## Consequências

- Diagnóstico depende do `requisicaoId` (o suporte pede esse código ao usuário).
- Rastreamento distribuído completo (OpenTelemetry) é pendência.
