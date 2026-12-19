# Como contribuir

Bem-vindo(a) ao time. Este guia explica **como** trabalhamos e **por quê**. Leia antes do primeiro PR.

## Antes de começar

1. [README.md](README.md): o que é o sistema e como subir o ambiente.
2. [docs/arquitetura/visao-geral.md](docs/arquitetura/visao-geral.md): os serviços e o caminho de uma requisição.
3. As [ADRs](docs/adr/README.md) da área em que você vai mexer. Elas explicam o porquê de cada escolha;
   muita coisa que parece "complicada demais" é proteção deliberada.

## Regras inegociáveis

| Regra                                                                                                                                                                                                                             | Por quê                                                                                                                                                                                 |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Segurança primeiro.** Não desligue nem contorne um controle (RLS, guarda de contexto, CSRF, CSP, limites, `allowScripts`, idade mínima de pacotes) para "fazer funcionar". Se um controle atrapalha, discuta e registre em ADR. | O sistema guarda dados pessoais de consultoras e clientes (LGPD). Cada controle fecha um ataque descrito em [docs/seguranca/modelo-de-ameacas.md](docs/seguranca/modelo-de-ameacas.md). |
| **Toda mudança vem com a documentação dela e com o porquê.**                                                                                                                                                                      | O time cresce e muda; o motivo de uma decisão some se não estiver escrito.                                                                                                              |
| **Nenhum dado pessoal real** em código, teste, seed, log, print, issue ou PR. Use dados fictícios (`@exemplo.com`).                                                                                                               | Dado real em repositório é vazamento, e o histórico do Git não esquece.                                                                                                                 |
| **Nenhum segredo no repositório.** Os `.env` são gerados por `npm run configurar` e ficam fora do Git.                                                                                                                            | Segredo versionado precisa ser trocado ([resposta a incidentes](docs/seguranca/resposta-a-incidentes.md)).                                                                              |

## Fluxo de trabalho

1. Crie uma branch a partir de `main` com nome curto e descritivo (ex.: `potenciais-funil`).
2. Commits pequenos. Mensagem em português: a primeira linha diz o que muda, no imperativo (até ~72
   caracteres), e o corpo explica **por quê**.
3. Antes de abrir o PR, rode `npm run verificar`. É o mesmo que a CI roda: formato, lint, tipos e testes.
   Os testes de integração precisam do Docker ligado.
4. Abra o PR preenchendo o modelo (`.github/pull_request_template.md`), inclusive o checklist de
   segurança. PRs pequenos são revisados melhor e mais rápido.
5. Para fazer merge: aprovação de outra pessoa e CI verde. Ninguém faz merge do próprio PR sem revisão.
   A regra "Proteção da `main`" do GitHub (ruleset, ligada em 17/12/2026) barra push direto, push forçado e
   exclusão da `main`, e barra o merge enquanto um dos 10 checks não estiver verde: os jobs da CI, o Semgrep e o
   gitleaks. Ela vale para todo mundo, administradores inclusive
   ([ADR 0022](docs/adr/0022-seguranca-da-ci.md#repositório-público-atualização-de-17122026)). A regra não
   exige um número mínimo de aprovações: a revisão continua combinada.

## Onde documentar cada mudança

| Mudou...                                | Atualize                                                                                                                                                                                                                                                                                                                          |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rota nova ou alterada                   | [docs/api/referencia.md](docs/api/referencia.md) e `docs/servicos/<serviço>.md`. Prefixo novo também entra na tabela de rotas do gateway (`servicos/gateway/src/roteamento/rotas.ts`).                                                                                                                                            |
| Tabela ou coluna                        | [docs/dados/modelo.md](docs/dados/modelo.md) e uma migração revisada ([migrações](docs/dados/migracoes.md))                                                                                                                                                                                                                       |
| Permissão ou papel                      | `packages/contratos/src/permissoes.ts` e [docs/seguranca/controles.md](docs/seguranca/controles.md)                                                                                                                                                                                                                               |
| Evento entre serviços                   | `packages/contratos/src/eventos.ts` e [docs/arquitetura/eventos.md](docs/arquitetura/eventos.md)                                                                                                                                                                                                                                  |
| Variável de ambiente                    | `src/ambiente.ts` do serviço, o `.env.exemplo` dele e [docs/guias/configuracao.md](docs/guias/configuracao.md). Se for segredo, também `scripts/configurar-ambiente.mjs` e `docker-compose.yml`, e avise no PR que quem já tem o ambiente precisa rodar `npm run configurar -- --forcar` ([por quê](docs/guias/configuracao.md)). |
| Dependência nova                        | Motivo no PR; exceções e riscos aceitos em [docs/seguranca/dependencias.md](docs/seguranca/dependencias.md)                                                                                                                                                                                                                       |
| Decisão de arquitetura ou de tecnologia | Nova ADR ([como propor](docs/adr/README.md)). Para mudar uma decisão aceita, crie outra ADR que a substitua; não reescreva a antiga.                                                                                                                                                                                              |
| Regra de negócio                        | [docs/requisitos/regras-de-negocio.md](docs/requisitos/regras-de-negocio.md). Se resolveu uma pendência, marque-a em [pendencias.md](docs/requisitos/pendencias.md).                                                                                                                                                              |
| Algo que o usuário percebe              | [CHANGELOG.md](CHANGELOG.md), seção "Não lançado"                                                                                                                                                                                                                                                                                 |

Se você encontrou algo no código sem explicação na documentação, isso é um defeito: corrija ou abra uma
tarefa.

## Como escrevemos código

- **Idioma**: nomes do domínio, mensagens, documentação e commits em português. APIs de bibliotecas
  ficam como são.
- **TypeScript estrito** ([ADR 0003](docs/adr/0003-typescript-estrito.md)): sem `any`, e sem `as` para
  calar o compilador. Dado de fora (requisição, banco, evento, `.env`) é validado com Zod.
- **Toda rota** tem `@ExigePermissao({ recurso: ['acao'] })` ou `@Publico()` com um comentário do motivo.
  Sem nenhum dos dois, a guarda recusa a requisição.
- **Unidade e usuário** vêm sempre de `@Contexto()` (token verificado), nunca do corpo, da URL ou de um
  cabeçalho.
- **Entrada** é validada com os schemas de `@central/contratos` (`z.strictObject`: campo desconhecido é
  recusado). O `z` também vem de `@central/contratos`, nunca de `zod`: lá ele já está em português e sem
  geração de código ([ADR 0020](docs/adr/0020-zod-sem-compilacao.md)). O lint recusa o import direto.
- **Dados da unidade** são lidos e gravados dentro de `banco.naUnidade(contexto, (tx) => ...)`, com filtro
  por `unidade_id` também na consulta (defesa em profundidade sobre o RLS).
- **Eventos** são gravados com `outbox.add(tx, ...)` na mesma transação do dado, com dados mínimos.
- **Erros** seguem Problem Details e nunca expõem detalhes internos ([docs/api/erros.md](docs/api/erros.md)).
- **Logs** usam mensagem fixa e um objeto com os dados. Nunca interpole dado variável na mensagem e
  nunca registre senha, token ou dado pessoal ([docs/seguranca/logs.md](docs/seguranca/logs.md)).
- **Web**: sem `style={{...}}`, `<script>` inline nem `dangerouslySetInnerHTML`. Detalhes em
  [docs/web/estilo.md](docs/web/estilo.md).

Passo a passo para criar um módulo ou um serviço novo: [docs/guias/criar-servico.md](docs/guias/criar-servico.md).

## Testes

Toda mudança de comportamento vem com teste, cobrindo o caminho feliz **e as recusas**: 401, 403, 404 de
outra unidade e validação. Os testes de integração usam PostgreSQL e RabbitMQ reais (Testcontainers),
porque o RLS, as permissões do banco e a mensageria não podem ser simulados com confiança. Detalhes em
[docs/guias/testes.md](docs/guias/testes.md).

## Dependências

Versão exata, publicada há pelo menos 7 dias, e scripts de instalação negados até alguém ler o script.
O npm aplica as duas regras sozinho (`.npmrc`). Antes de adicionar um pacote, siga
[docs/seguranca/dependencias.md](docs/seguranca/dependencias.md).

## Segurança

Achou uma vulnerabilidade? **Não abra issue pública.** Siga o [SECURITY.md](SECURITY.md).
