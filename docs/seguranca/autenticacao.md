# Autenticação

Serviço: identidade (Better Auth 1.7). Decisões: [ADR 0007](../adr/0007-autenticacao-better-auth.md),
[ADR 0009](../adr/0009-hash-de-senha-argon2id.md).

## Fluxos

```mermaid
flowchart TD
  A[Script cli:criar-unidade] -->|cria unidade + diretora com senha aleatória| B[Link de uso único]
  B -->|diretora define a senha| C[Login]
  D[Diretora/administração cria convite] -->|link /convite/ID, 3 dias| E[Pessoa convidada]
  E -->|POST /api/convites/ID/cadastro: nome + senha| F[Conta criada e verificada]
  F --> C
  C -->|aceita convite| G[Membro da unidade com o papel do convite]
```

- **Login**: `POST /api/auth/sign-in/email`. Sessão de 7 dias, renovada a cada dia de uso; fica no banco.
- **Unidade ativa**: quem tem uma unidade entra com ela selecionada; quem tem várias escolhe
  (`organization/set-active`, que confere o vínculo; tentar uma unidade alheia **zera** a unidade ativa).
- **Sair**: `POST /api/auth/sign-out` revoga a sessão no servidor.
- **Definir/redefinir senha**: link com token de uso único (1 h). Redefinir senha encerra as outras sessões.
  "Esqueci minha senha" self-service fica desligado até existir provedor de e-mail.

## Política de senha

- 12 a 128 caracteres; sem exigências de símbolos (NIST SP 800-63B): frases longas são melhores.
- Em produção, a senha é comparada com a base Have I Been Pwned por **k-anonimato** (só os 5 primeiros
  caracteres do SHA-1 saem do servidor). Se o serviço externo estiver fora do ar, a definição falha e a
  pessoa tenta de novo (falha fechada).
- Hash Argon2id (19 MiB, 2 iterações).

## Limite de tentativas (no banco, vale entre instâncias)

| Rota                                  | Limite                                                |
| ------------------------------------- | ----------------------------------------------------- |
| `/sign-in/email`                      | 5 por minuto por IP                                   |
| `/reset-password`, `/change-password` | 5 a cada 15 min                                       |
| `/request-password-reset`             | 3 a cada 15 min (rota desligada sem e-mail)           |
| `/organization/invite-member`         | 30 por hora                                           |
| `/api/convites/:id/cadastro`          | 5 por minuto por IP (limitador do Nest na identidade) |
| Demais                                | 100 por minuto                                        |

O IP é o do cliente real: o proxy reverso substitui o `X-Forwarded-For`, o gateway só confia nele vindo
do proxy e repassa à identidade em cabeçalho interno, aceito só com a chave do gateway.

## Cookies

Nome `central.session_token` (desenvolvimento) / `__Secure-central.session_token` (produção, HTTPS).
`HttpOnly`, `SameSite=Lax`, `Path=/`. Assinado com `BETTER_AUTH_SECRET`; o token puro também fica no banco.

## Rotas desligadas

`/sign-up/email`, `/organization/create`, `/organization/delete`, `/update-session` e, sem e-mail,
`/request-password-reset`. Respondem 404.
