# Segurança entre serviços

Com microsserviços, "quem está pedindo?" precisa ser respondido em **cada** serviço, e a rede interna
não pode ser tratada como confiável. Este documento descreve como fazemos isso. Decisão:
[ADR 0013](../adr/0013-gateway-e-token-de-contexto.md).

## Três mecanismos

| Mecanismo               | Entre quem                    | O que prova                                                  |
| ----------------------- | ----------------------------- | ------------------------------------------------------------ |
| Cookie de sessão        | navegador/app → gateway       | A pessoa fez login (sessão guardada no banco da identidade). |
| Chave do gateway        | gateway → identidade          | A chamada veio do gateway (não de outro container da rede).  |
| Token de contexto (JWT) | gateway → serviços de domínio | Usuário, unidade ativa, papel e nome, conferidos AGORA.      |

### 1. Cookie de sessão (borda)

Emitido pelo Better Auth na identidade e repassado pelo gateway nas rotas `/api/auth/*`. `HttpOnly`
(JavaScript não lê), `SameSite=Lax` (não vai em POST de outro site), `Secure` com prefixo `__Secure-` em
produção. A sessão fica no banco: sair ou ser removido tem efeito imediato. Detalhes:
[seguranca/autenticacao.md](../seguranca/autenticacao.md).

**O cookie nunca sai do gateway para serviços de domínio.** Só a identidade o recebe.

### 2. Chave do gateway

Segredo compartilhado (`CHAVE_DO_GATEWAY`, 32+ caracteres) que o gateway envia no cabeçalho
`x-central-chave-gateway`. A identidade compara em tempo constante e recusa (403) qualquer chamada sem
ela, exceto saúde e a chave pública (`/interno/jwks`). Isso impede que um container comprometido na mesma
rede troque sessões por tokens ou forje o IP do cliente usado no limite de tentativas.

Evolução prevista: trocar por mTLS quando a plataforma de produção for escolhida (pendência).

### 3. Token de contexto

JWT assinado com **Ed25519** pela identidade (só ela tem a chave privada), válido por **60 segundos**:

```jsonc
{
  "iss": "central-identidade",
  "aud": "central-servicos",
  "sub": "<usuário>",
  "uni": "<unidade>",
  "pap": "administrador",
  "nom": "Nome",
  "sid": "<sessão>",
  "iat": 0,
  "exp": 60,
  "jti": "<único>",
}
```

Cabeçalho `typ: central-contexto+jwt`. Os serviços verificam com a chave pública publicada em
`GET /interno/jwks` (com cache; troca de chave pelo `kid`) e exigem emissor, público, tipo, algoritmo,
validade e as claims. Código: `packages/nucleo/src/acesso/token-de-contexto.ts` e `guarda-de-contexto.ts`.

Por que assim:

- **Assimétrico**: um serviço comprometido consegue ler tokens, mas não fabricar um token de outra unidade.
- **Curto**: vazado em log ou memória, perde o valor em um minuto. A sessão real continua sendo checada
  na identidade a cada requisição (inclusive se a pessoa ainda é membro da unidade).
- **Autocontido**: o serviço não consulta a identidade a cada requisição (só busca a chave pública).

## O que o gateway faz em cada requisição

1. Cabeçalhos de segurança, limite de 100 KB, só JSON, CSRF (Fetch Metadata/Origin), limite por IP real.
2. **Normaliza o caminho** antes de rotear (`/api/consultoras/../auth` vira `/api/auth`) e recusa formas
   ambíguas (`%2F`, `\`). Assim o gateway e o serviço sempre enxergam o mesmo caminho.
3. Procura o prefixo na [tabela de rotas](../../servicos/gateway/src/roteamento/rotas.ts); fora dela, 404.
   Rotas `/interno/*` nunca são expostas.
4. Rota protegida: troca o cookie por token na identidade. Sem cookie: 401 sem chamar ninguém.
5. Repassa ao serviço só os cabeçalhos da **lista permitida** do modo da rota. Cabeçalhos internos que o
   cliente tente enviar (`authorization`, `x-central-*`) são descartados e recriados pelo gateway.
6. Devolve só cabeçalhos permitidos da resposta (Set-Cookie apenas das rotas de autenticação).
7. Serviço fora do ar: 503; lento: 504 (10 s); sempre em problem+json, sem detalhes internos.

## Rede

No compose (e recomendado em produção):

- **borda**: proxy, web, gateway. É de onde o gateway aceita `X-Forwarded-For` (`PROXIES_CONFIAVEIS`).
- **interna**: gateway, identidade, equipe, execução, desenvolvimento, banco e RabbitMQ. Proxy e web **não alcançam** serviços nem banco.

## Testes que provam

- `servicos/gateway/test/gateway.e2e-spec.ts`: cabeçalhos descartados, cookie não vaza, rotas internas
  não expostas, normalização de caminho, CSRF, limites, falhas de serviço.
- `servicos/identidade/test/contexto.e2e-spec.ts`: sem chave do gateway tudo é negado; removido perde o
  token na hora; chave pública sem a parte privada.
- `servicos/equipe/test/acesso.e2e-spec.ts`: sem token, token de outra chave, esquema errado: 401.
- `packages/nucleo/src/acesso/token-de-contexto.spec.ts`: adulteração, expiração, emissor/público/tipo
  errados, `alg: none`.
- `testes/ponta-a-ponta`: o fluxo inteiro com os serviços reais.
