# 0013 — Gateway único e token de contexto entre serviços

- Situação: Aceita
- Data: 2026-12-01

## Contexto

Com microsserviços, cada serviço precisa saber quem pede e em qual unidade, sem confiar na rede interna e
sem que cada um implemente sessão e cookies.

## Decisão

- **Gateway em NestJS** como única porta pública da API: cabeçalhos de segurança, CSRF, limite de corpo e
  de requisições por IP real, normalização de caminho, tabela de rotas explícita, listas de cabeçalhos
  permitidos.
- Para rotas protegidas, o gateway troca o cookie por um **token de contexto** na identidade
  (`POST /interno/contexto`, que confere sessão, unidade ativa e vínculo **a cada requisição**).
- O token é um JWT **Ed25519** de **60 s** (`iss`, `aud`, `typ`, `sub`, `uni`, `pap`, `nom`, `sid`, `jti`); os
  serviços verificam com a chave pública da identidade (JWKS, com cache).
- Gateway → identidade usa a **chave do gateway** (segredo compartilhado, comparação em tempo constante).
- O cookie nunca vai para serviços de domínio; cabeçalhos internos enviados pelo cliente são descartados.

Detalhes: [arquitetura/seguranca-entre-servicos.md](../arquitetura/seguranca-entre-servicos.md).

## Alternativas consideradas

- **Cada serviço valida a sessão na identidade**: cada serviço receberia cookies e dependeria da identidade
  a cada requisição; mais superfície.
- **Gateway pronto (Kong, Envoy, Traefik com forward-auth)**: mais uma tecnologia fora do TypeScript e
  regras de segurança menos testáveis na nossa suíte; pode ser reavaliado junto com a plataforma.
- **JWT longo emitido no login (sem sessão no banco)**: revogação só ao expirar; descartado.
- **Segredo HMAC compartilhado para assinar**: qualquer serviço poderia fabricar tokens; descartado.

## Consequências

- Uma chamada interna extra (gateway → identidade) por requisição protegida; aceitável no porte atual. Um
  cache curto pode ser adicionado depois, sabendo que atrasa a revogação.
- Rotação da chave do token: publicar a nova (novo `kid`) junto com a antiga, trocar a de assinatura,
  remover a antiga depois de alguns minutos.
- A chave do gateway deve migrar para mTLS quando a plataforma for escolhida.
