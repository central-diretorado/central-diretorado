# Logs

Decisão: [ADR 0018](../adr/0018-erros-e-logs.md).

## Regras para o time

1. **Dado variável vai em objeto, nunca na mensagem.** O mascaramento (`redact`) só atua em objetos.
   ```ts
   // certo
   this.logger.warn('Convite recusado', { requisicaoId, motivo: 'expirado' });
   // errado: e-mail interpolado na mensagem não é mascarado
   this.logger.warn(`Convite de ${email} recusado`);
   ```
2. **Nunca registre**: senha, token, cookie, cabeçalho `authorization`, chave, corpo de requisição inteiro,
   SQL com parâmetros, telefone/e-mail/observações de pessoas.
3. Registre o **modelo da rota** (`/api/consultoras/:id`), não a URL.
4. Erros do banco: use `descreverErroParaLog` (só SQLSTATE e restrição).
5. Todo log de requisição leva o `requisicaoId` (o mesmo em gateway e serviços).

## O que já é registrado

| Evento                                          | Nível | Campos                                                            |
| ----------------------------------------------- | ----- | ----------------------------------------------------------------- |
| Requisição concluída                            | log   | requisicaoId, método, rota (modelo), status, duração              |
| Acesso recusado (401/403)                       | warn  | requisicaoId, método, rota, status, código, usuarioId (se houver) |
| Erro inesperado (5xx)                           | error | requisicaoId, método, rota, descrição segura do erro              |
| Indisponibilidade deliberada (503 de prontidão) | warn  | requisicaoId, rota                                                |
| Rota sem regra de acesso                        | error | rota, método                                                      |
| Falha ao chamar serviço interno (gateway)       | error | requisicaoId, destino (host), motivo                              |

Chaves mascaradas em qualquer profundidade: `password`, `senha`, `token`, `secret`, `segredo`,
`authorization`, `cookie`, `set-cookie`, `accessToken`, `refreshToken`, `idToken`, `chave` e variações.

## Em produção

JSON de uma linha por evento, com o prefixo do serviço — pronto para qualquer coletor.

- **Retenção:** no mínimo 6 meses, guardados pela empresa que opera o sistema. Foi decidido pela diretora em
  09/12/2026 ([LGPD](lgpd.md#retenção)).
- **Ainda a definir com a plataforma:** o prazo máximo e quem pode ler os logs. Os logs contêm IDs de usuários.
- **Registro de acesso:** os logs não guardam IP. O registro de acesso do Marco Civil (IP, data e hora) fica nas
  sessões da identidade ([ADR 0029](../adr/0029-retencao-por-anonimizacao.md)).
