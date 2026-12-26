# Registros de decisão de arquitetura (ADRs)

Cada arquivo registra UMA decisão: o contexto, o que foi decidido, as alternativas consideradas e as
consequências (inclusive as ruins). Por que fazemos isso: [0001](0001-registrar-decisoes.md).

| Nº                                                               | Decisão                                                                   | Situação |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------- | -------- |
| [0001](0001-registrar-decisoes.md)                               | Registrar decisões em ADRs                                                | Aceita   |
| [0002](0002-monorepo-typescript.md)                              | Monorepo TypeScript com npm workspaces                                    | Aceita   |
| [0003](0003-typescript-estrito.md)                               | TypeScript estrito em todo o código                                       | Aceita   |
| [0004](0004-cadeia-de-dependencias.md)                           | Defesas da cadeia de dependências                                         | Aceita   |
| [0005](0005-microsservicos.md)                                   | Microsserviços (substitui o monólito modular)                             | Aceita   |
| [0006](0006-isolamento-por-unidade-com-rls.md)                   | Isolamento por unidade com RLS do PostgreSQL                              | Aceita   |
| [0007](0007-autenticacao-better-auth.md)                         | Autenticação com Better Auth no serviço de identidade                     | Aceita   |
| [0008](0008-papeis-e-permissoes.md)                              | Papéis e permissões por unidade                                           | Aceita   |
| [0009](0009-hash-de-senha-argon2id.md)                           | Hash de senha com Argon2id                                                | Aceita   |
| [0010](0010-web-nextjs-mesmo-dominio.md)                         | Web Next.js no mesmo domínio da API, CSP com nonce                        | Aceita   |
| [0011](0011-containers.md)                                       | Containers endurecidos                                                    | Aceita   |
| [0012](0012-app-expo.md)                                         | App Expo sem segredos, sessão no armazenamento seguro                     | Aceita   |
| [0013](0013-gateway-e-token-de-contexto.md)                      | Gateway único e token de contexto entre serviços                          | Aceita   |
| [0014](0014-banco-por-servico.md)                                | Um banco por serviço                                                      | Aceita   |
| [0015](0015-mensageria-rabbitmq-outbox.md)                       | RabbitMQ com caixa de saída transacional                                  | Aceita   |
| [0016](0016-nucleo-compartilhado.md)                             | Pacote de infraestrutura compartilhada sem regra de negócio               | Aceita   |
| [0017](0017-contratos-zod.md)                                    | Contratos compartilhados com Zod                                          | Aceita   |
| [0018](0018-erros-e-logs.md)                                     | Erros em Problem Details e logs sem dados pessoais                        | Aceita   |
| [0019](0019-testes.md)                                           | Testes com banco e mensageria reais                                       | Aceita   |
| [0020](0020-zod-sem-compilacao.md)                               | Zod sem compilação, configurado no pacote de contratos                    | Aceita   |
| [0021](0021-referencias-entre-servicos-por-id.md)                | Referências entre serviços só pelo ID, nomes montados na tela             | Aceita   |
| [0022](0022-seguranca-da-ci.md)                                  | Segurança da CI sem licença paga do GitHub                                | Aceita   |
| [0023](0023-semgrep.md)                                          | Análise estática de segurança com o Semgrep CE                            | Aceita   |
| [0024](0024-dia-e-hora-no-relogio-da-unidade.md)                 | Dia e hora da agenda no relógio da unidade, sem fuso no valor             | Aceita   |
| [0025](0025-reativacao-confirmada-pelo-status-oficial.md)        | Reativação confirmada pelo status oficial, base configurada pela unidade  | Aceita   |
| [0026](0026-universidade-mk-no-servico-de-desenvolvimento.md)    | Universidade MK no serviço de desenvolvimento, "sem registro" por padrão  | Aceita   |
| [0027](0027-metas-com-fechamento-mensal.md)                      | Metas lidas na hora, fechamento mensal confirmado, sem elegibilidade      | Aceita   |
| [0028](0028-trilhas-com-plano-copiado-da-padrao.md)              | Trilha padrão cadastrável; o plano individual copia as etapas             | Aceita   |
| [0029](0029-retencao-por-anonimizacao.md)                        | Retenção por anonimização, com registro de exclusões fora do banco        | Aceita   |
| [0030](0030-clientes-da-unidade-com-consentimento-de-ofertas.md) | Clientes da unidade; ficha sem texto livre; consentimento só de acréscimo | Aceita   |
| [0031](0031-vendas-com-catalogo-e-recebimentos.md)               | Vendas sem edição: cancelar e registrar de novo; indicadores na hora      | Aceita   |
| [0032](0032-pedidos-de-titulares.md)                             | Pedidos de titulares: exportação e eliminação em todos os serviços        | Aceita   |
| [0033](0033-ambiente-de-demonstracao.md)                         | Ambiente de demonstração: Droplet, túnel da Cloudflare e Access           | Aceita   |
| [0034](0034-trivy-nas-imagens.md)                                | Varredura de vulnerabilidades das imagens com o Trivy                     | Aceita   |
| [0035](0035-passo-a-passo-com-etapas-que-viram-tarefas.md)       | Passo a passo: roteiros cujas etapas viram tarefas                        | Aceita   |

## Como propor uma decisão

1. Copie o modelo abaixo para `docs/adr/NNNN-titulo-curto.md` (próximo número).
2. Abra o pull request junto com a mudança de código (ou antes dela, para discutir).
3. Decisão que substitui outra: marque a antiga como "Substituída por NNNN" — não apague.

```markdown
# NNNN — Título

- Situação: Proposta | Aceita | Substituída por NNNN
- Data: AAAA-MM-DD

## Contexto

O problema e as forças em jogo.

## Decisão

O que faremos.

## Alternativas consideradas

O que mais foi avaliado e por que não.

## Consequências

O que melhora, o que piora, o que precisa ser feito por causa disso.
```
