# Controles de segurança

O que protege o sistema, onde está implementado e qual teste prova. Referências: OWASP Top 10 (2025) e
ASVS 5.0. Mudou um controle? Atualize esta tabela no mesmo PR.

## Acesso e isolamento (OWASP A01)

| Controle                                                                                                         | Onde                                                                                        | Teste                                                                                                                                            |
| ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Isolamento por unidade no banco (RLS forçado + filtro no código)                                                 | `packages/nucleo/src/banco`, migrações dos serviços                                         | `banco.e2e-spec.ts` da equipe, da execução e do desenvolvimento, `consultoras.e2e-spec.ts`                                                       |
| Serviço recusa subir com papel superusuário/dono ou tabela sem RLS                                               | `verificacao-de-seguranca.ts`                                                               | `banco.e2e-spec.ts`                                                                                                                              |
| Toda rota declara `@ExigePermissao` ou `@Publico`; sem declaração = negada                                       | `guarda-de-contexto.ts`                                                                     | `acesso.e2e-spec.ts` da equipe, da execução e do desenvolvimento                                                                                 |
| Papel do usuário relido a cada requisição (removido perde acesso na hora)                                        | `identidade/src/acesso/contexto.controller.ts`                                              | `identidade/test/contexto.e2e-spec.ts`, ponta a ponta                                                                                            |
| Recurso de outra unidade responde 404                                                                            | serviços de domínio                                                                         | `consultoras.e2e-spec.ts`, `potenciais.e2e-spec.ts`, `tarefas.e2e-spec.ts`, `agenda.e2e-spec.ts`, `reativacao.e2e-spec.ts`, `cursos.e2e-spec.ts` |
| Referência a outro serviço (só ID) não revela dado de outra unidade: o nome vem do dono, com a sessão de quem vê | `apps/web/src/lib/referencias.ts`, ADR 0021                                                 | `consultoras.e2e-spec.ts` e `potenciais.e2e-spec.ts` (busca por `ids` só na unidade)                                                             |
| Busca em lote limitada a 100 IDs válidos                                                                         | `contratos/src/comum.ts` (`idsQuerySchema`)                                                 | `comum.spec.ts`, `consultoras.e2e-spec.ts`                                                                                                       |
| FKs compostas `(unidade_id, id)`                                                                                 | `consultoras.schema.ts`, `potenciais.schema.ts`, `reativacao.schema.ts`, `cursos.schema.ts` | `consultoras.e2e-spec.ts` (iniciadora de outra unidade), `banco.e2e-spec.ts` (acompanhamento e registro de curso de outra unidade)               |
| Consultora não lista membros/convites da unidade                                                                 | hook no `auth.ts`                                                                           | ponta a ponta                                                                                                                                    |
| Consultora não vê nem altera tarefas nem a agenda da unidade                                                     | `permissoes.ts` (`tarefa:*`, `compromisso:*`)                                               | `permissoes.spec.ts`, `tarefas.e2e-spec.ts`, `agenda.e2e-spec.ts`, ponta a ponta                                                                 |
| Consultora não vê a reativação; mudar a regra da base exige permissão própria (`reativacao:configurar`)          | `permissoes.ts` (`reativacao:*`)                                                            | `permissoes.spec.ts`, `reativacao.e2e-spec.ts`                                                                                                   |
| Consultora não vê nem marca a Universidade MK                                                                    | `permissoes.ts` (`curso:*`)                                                                 | `permissoes.spec.ts`, `cursos.e2e-spec.ts`                                                                                                       |
| Só a diretora vê e registra pedidos de titulares (exportação e eliminação); a administradora não                 | `permissoes.ts` (`titular:*`), ADR 0032                                                     | `permissoes.spec.ts`, `titulares.e2e-spec.ts` (equipe, execução e desenvolvimento: 403, outra unidade, sem cache)                                |
| Tarefa, compromisso e histórico não são apagados pela aplicação                                                  | migrações 0001 e 0003 da execução (sem `DELETE`)                                            | `execucao/test/banco.e2e-spec.ts`                                                                                                                |
| Curso, registro de curso e histórico não são apagados pela aplicação                                             | migração 0001 do desenvolvimento (sem `DELETE`)                                             | `desenvolvimento/test/banco.e2e-spec.ts`                                                                                                         |
| Consultora não vê nem aplica o passo a passo; aplicar e cancelar pedem também `tarefa:*`                         | `permissoes.ts` (`roteiro:*`), ADR 0035                                                     | `permissoes.spec.ts`, `roteiros.e2e-spec.ts`, ponta a ponta                                                                                      |
| Roteiro e aplicação não são apagados; a aplicação só muda no andamento e no cancelamento                         | migração 0015 da execução (sem `DELETE`, `UPDATE` por coluna)                               | `execucao/test/banco.e2e-spec.ts`                                                                                                                |
| Catálogo limitado a 100 cursos por unidade (listas sem paginação com tamanho conhecido)                          | `cursos.service.ts` (`MAXIMO_DE_CURSOS_POR_UNIDADE`)                                        | `cursos.e2e-spec.ts`                                                                                                                             |
| Administrador não cria, não promove nem rebaixa diretora; unidade nunca sem diretora                             | Better Auth (creatorRole)                                                                   | `convites.e2e-spec.ts`, `papeis.e2e-spec.ts`                                                                                                     |

## Autenticação e sessão (A07)

| Controle                                                           | Onde                                  | Teste                                     |
| ------------------------------------------------------------------ | ------------------------------------- | ----------------------------------------- |
| Cadastro só por convite (sign-up HTTP desligado)                   | `auth.ts` (`disabledPaths`)           | `autenticacao.e2e-spec.ts`, ponta a ponta |
| Unidade só criada pelo script de administração                     | `auth.ts`, `scripts/criar-unidade.ts` | `criar-unidade.e2e-spec.ts`               |
| Argon2id (19 MiB, t=2)                                             | `senha.ts`                            | `senha.spec.ts`                           |
| Senha 12–128, checagem anônima de vazamento em produção            | `auth.ts`, `contratos/convites.ts`    | `convites.e2e-spec.ts`                    |
| Limite de tentativas no banco, por IP real (login 5/min)           | `auth.ts`, gateway                    | `autenticacao.e2e-spec.ts`                |
| Mesma resposta para "usuário não existe" e "senha errada"          | Better Auth                           | `autenticacao.e2e-spec.ts`                |
| Cookie HttpOnly, SameSite=Lax, Secure em produção; sessão no banco | `auth.ts`                             | `autenticacao.e2e-spec.ts`                |
| Sair revoga a sessão no servidor                                   | Better Auth                           | `autenticacao.e2e-spec.ts`, ponta a ponta |
| Link de definição de senha de uso único (1 h)                      | Better Auth                           | `criar-unidade.e2e-spec.ts`               |

## Entre serviços (A01/A04)

| Controle                                                                         | Onde                   | Teste                                                         |
| -------------------------------------------------------------------------------- | ---------------------- | ------------------------------------------------------------- |
| Token de contexto Ed25519, 60 s, emissor/público/tipo/claims verificados         | `nucleo/src/acesso`    | `token-de-contexto.spec.ts`, `equipe/test/acesso.e2e-spec.ts` |
| Só o gateway chama a identidade (chave interna, comparação em tempo constante)   | `guarda-do-gateway.ts` | `contexto.e2e-spec.ts`                                        |
| Cookie não vai a serviços de domínio; cabeçalhos internos do cliente descartados | `encaminhador.ts`      | `gateway.e2e-spec.ts`                                         |
| Tabela de rotas explícita; `/interno/*` nunca exposto                            | `rotas.ts`             | `gateway.e2e-spec.ts`                                         |
| Caminho normalizado antes de rotear; `%2F` e `\` recusados                       | `encaminhador.ts`      | `gateway.e2e-spec.ts`                                         |
| Redes borda/interna separadas                                                    | `docker-compose.yml`   | revisão                                                       |

## Entrada de dados e injeção (A03/A05)

| Controle                                                                                                                                                    | Onde                                        | Teste                                            |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------ |
| Validação Zod com objeto estrito (campo desconhecido recusado)                                                                                              | `contratos`, `StandardSchemaValidationPipe` | `consultoras.spec.ts`, `consultoras.e2e-spec.ts` |
| Zod sem geração de código (`jitless`), configurado nos contratos; `import` direto de `zod` recusado no lint ([ADR 0020](../adr/0020-zod-sem-compilacao.md)) | `contratos/src/zod.ts`, `.oxlintrc.json`    | `zod.spec.ts`                                    |
| SQL sempre parametrizado (Drizzle); `set_config` com parâmetros                                                                                             | repositórios, `banco.ts`                    | — (por construção)                               |
| Busca com `%` e `_` escapados                                                                                                                               | `consultoras.repository.ts`                 | `consultoras.e2e-spec.ts`                        |
| Só JSON; corpo até 100 KB; JSON com `__proto__` recusado                                                                                                    | `nucleo/src/http`                           | `gateway.e2e-spec.ts`                            |
| XSS: React escapa saída; CSP com nonce; `dangerouslySetInnerHTML` proibido no lint                                                                          | web                                         | teste no navegador (XSS armazenado não executa)  |

## Cabeçalhos, CSRF e CORS (A05)

| Controle                                                        | Onde                                       | Teste                                |
| --------------------------------------------------------------- | ------------------------------------------ | ------------------------------------ |
| CSP `default-src 'none'` na API; CSP com nonce na web           | `nucleo/src/http`, `apps/web/src/proxy.ts` | `gateway.e2e-spec.ts`, `csp.spec.ts` |
| HSTS, nosniff, X-Frame-Options DENY, Referrer-Policy, COOP/CORP | idem                                       | `gateway.e2e-spec.ts`                |
| CSRF por Fetch Metadata/Origin + SameSite + só JSON             | `nucleo/src/http`, Better Auth             | `gateway.e2e-spec.ts`                |
| CORS desligado (mesmo domínio)                                  | arquitetura                                | `gateway.e2e-spec.ts`                |
| Open redirect bloqueado (`?voltar=`, `callbackURL`)             | `destino-seguro.ts`, Better Auth           | `destino-seguro.spec.ts`             |

A recusa de CSRF sai com `codigo` `ORIGEM_RECUSADA` e vira aviso no log (evento de segurança). Uma requisição
**sem** `Origin` e **sem** `Sec-Fetch-Site` passa nessa verificação de propósito. Navegadores atuais mandam
ao menos um dos dois em todo POST; sem nenhum, a requisição veio de fora de um navegador (curl, outro
servidor), e aí não existe vítima para o CSRF: quem a faz já precisaria ter o cookie. Navegadores antigos
ficam cobertos pelas outras camadas: o cookie de sessão é `SameSite=Lax` (não vai em POST entre sites), e a
API só aceita JSON. Um formulário HTML de outro site não consegue enviar JSON sem CORS, que está desligado,
e `text/plain` recebe 415.

## Dados, erros e logs (A09/A10)

| Controle                                                                                  | Onde                                                                              | Teste                                            |
| ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------ |
| 5xx genérico; erro do banco sem SQL/parâmetros                                            | `nucleo/src/erros`                                                                | `filtro-de-erros.spec.ts`, `gateway.e2e-spec.ts` |
| Histórico de alterações por gatilho, somente acréscimo                                    | migração 0001 da equipe                                                           | `banco.e2e-spec.ts`                              |
| Consultora arquivada, não apagada (sem DELETE para a aplicação)                           | migração 0001                                                                     | `banco.e2e-spec.ts`                              |
| Contatos do funil somente acréscimo (sem UPDATE/DELETE); potencial arquivado, não apagado | migração 0003 da equipe                                                           | `banco.e2e-spec.ts`                              |
| Conversão de potencial atômica, com a linha bloqueada (sem início em dobro)               | `potenciais.service.ts`, CHECK e índice único                                     | `potenciais.e2e-spec.ts`, `banco.e2e-spec.ts`    |
| Reativação só pelo status oficial, na mesma transação; sem rota para marcar "reativada"   | `confirmacao-de-reativacao.ts`, CHECK                                             | `reativacao.e2e-spec.ts`                         |
| Contatos da reativação somente acréscimo; acompanhamento finalizado imutável (gatilho)    | migração 0005 da equipe                                                           | `banco.e2e-spec.ts`                              |
| Logs com redact e sem URL/IDs                                                             | `nucleo/src/logs`, `nucleo/src/http`                                              | revisão                                          |
| Evento sem contato pessoal                                                                | `eventos-de-consultora.ts`, `eventos-de-potencial.ts`, `eventos-de-reativacao.ts` | `eventos.e2e-spec.ts`, `reativacao.e2e-spec.ts`  |

## Configuração, cadeia de suprimentos e infraestrutura (A02/A06/A08)

| Controle                                                                                                        | Onde                                     | Teste                                                             |
| --------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ----------------------------------------------------------------- |
| Ambiente validado na partida; configuração insegura em produção impede subir                                    | `ambiente.ts` de cada serviço            | `nucleo`/serviços (unidade)                                       |
| Idade mínima de versões, scripts de instalação aprovados, sem git/URL                                           | `.npmrc`, `package.json`                 | CI (`npm ci`)                                                     |
| Lockfile: versão nova com 7+ dias e cada pacote no endereço do registro                                         | `verificar-lockfile.mjs`                 | `verificar-lockfile.spec.mjs`, CI                                 |
| `npm audit` alto/crítico em todas as dependências                                                               | `.github/workflows/ci.yml`               | CI                                                                |
| Alertas e correções de segurança do Dependabot                                                                  | GitHub (configurações)                   | CI (verificação do lockfile)                                      |
| Análise estática de segurança (Semgrep CE); achado barra o PR                                                   | `seguranca-estatica.yml`                 | CI (PR, main e semanal)                                           |
| Vulnerabilidades das imagens (Trivy): HIGH/CRITICAL com correção barra o PR; contagens só, sem lista em público | `varrer-imagem`, `seguranca-imagens.yml` | CI (PR, main e semanal), `verificar-trivyignore.spec.mjs`         |
| Ações por SHA, imagens por digest, Dependabot com espera                                                        | `.github`, Dockerfiles                   | revisão                                                           |
| Containers sem root, só leitura, sem capacidades                                                                | Dockerfiles, compose                     | revisão                                                           |
| Papel de banco sem DDL; RabbitMQ: serviço publica e lê só a própria fila                                        | migrações, `infra/rabbitmq`              | `banco.e2e-spec.ts`, `eventos.e2e-spec.ts`, `consumo.e2e-spec.ts` |
| Consumidor confere quem publicou (`user-id` validado pelo broker) e a versão; o resto vai para a fila de mortos | `@central/nucleo/mensageria`             | `consumidor-rabbitmq.spec.ts`, `consumo.e2e-spec.ts`              |
| Segredos fora do git; gerados por dev (`npm run configurar`)                                                    | `.gitignore`, `scripts/`                 | revisão                                                           |

## Lacunas conhecidas (planejadas)

- MFA para diretora/administração; provedor de e-mail (redefinição de senha self-service).
- mTLS entre serviços (depende da plataforma); rastreamento distribuído (OpenTelemetry).
- Varredura de vulnerabilidades das imagens na CI; backup/restauração testados por banco.
- Análise estática com fluxo de dados entre arquivos: o CodeQL exige licença paga em repositório privado
  ([ADR 0022](../adr/0022-seguranca-da-ci.md)). O Semgrep CE analisa um arquivo de cada vez, e parte das regras de
  Node não reconhece o prefixo `node:` ([ADR 0023](../adr/0023-semgrep.md)).
- Merge na `main` sem exigência técnica de CI verde e revisão: no plano Free, repositório privado não tem proteção
  de branch ([ADR 0022](../adr/0022-seguranca-da-ci.md)). Vale a regra do [CONTRIBUTING](../../CONTRIBUTING.md), e
  hoje só quem administra a organização tem escrita no repositório.
- Política de retenção de dados e do histórico (LGPD) — ver [lgpd.md](lgpd.md).
