# 0007 — Autenticação com Better Auth no serviço de identidade

- Situação: Aceita
- Data: 2026-12-01

## Contexto

Stack definida: **Better Auth** dentro do back-end, com organizações = unidades, convites, papéis e o
plugin Expo. Com microsserviços, ele vive no serviço de **identidade**.

## Decisão

- Better Auth 1.7 com e-mail e senha, plugin de organização (unidade) e plugin Expo, rotas em `/api/auth/*`
  (expostas pelo gateway). Configuração comentada opção a opção: `servicos/identidade/src/acesso/auth.ts`.
- **Cadastro só por convite.** `/sign-up/email` desligado via `disabledPaths` (vale só para HTTP; a criação
  interna continua possível). A conta nasce pelo convite (`POST /api/convites/:id/cadastro`): quem tem o
  link (ID aleatório, secreto, 3 dias de validade) define nome e senha; o e-mail é sempre o do convite.
- **Unidades não são autoatendimento.** Criar/excluir unidade por HTTP está desligado; a unidade e a
  diretora nascem pelo script `cli:criar-unidade`, que imprime um link de uso único para ela definir a senha.
- **Sessão no banco**, sem cache em cookie: sair ou ser removido vale na hora. 7 dias, renovada a cada dia de uso.
- **Cookies** `HttpOnly`, `SameSite=Lax`, `Secure` (prefixo `__Secure-`) em produção, prefixo `central`.
- **Limite de tentativas no banco** (vale entre instâncias): login 5/min, redefinição 3 a cada 15 min, etc.
  O IP do cliente vem do gateway (cabeçalho interno aceito só com a chave do gateway).
- **Senhas**: 12 a 128 caracteres, hash Argon2id ([0009](0009-hash-de-senha-argon2id.md)), checagem anônima
  contra senhas vazadas (Have I Been Pwned, k-anonimato) ligada em produção.
- Erros inesperados do Better Auth sobem para o nosso filtro (`onAPIError.throw`): sem isso ele imprime o
  SQL com os parâmetros no console.
- Telemetria do Better Auth desligada explicitamente.

## Alternativas consideradas

- `@nestjs/authentication` (novo no Nest 12): não é o Better Auth pedido e não traz organizações/convites prontos.
- Biblioteca de integração NestJS ↔ Better Auth da comunidade: preferimos ~60 linhas próprias, visíveis e
  testadas, com controle do IP do cliente e dos múltiplos Set-Cookie.

## Consequências

- Sem provedor de e-mail definido (pendência), "esqueci minha senha" fica desligado; a redefinição é pelo
  link gerado pelo script ou, para convidados, pelo link do convite.
- MFA (TOTP) para diretora/administração é pendência recomendada.
