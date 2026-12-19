# Qualidade e CI

`npm run verificar` roda localmente o mesmo que a CI.

| Etapa              | Ferramenta                                    | Por quê                                                                                            |
| ------------------ | --------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Formato            | Prettier (`.prettierrc.json`, 120 colunas)    | Diferenças de PR só com o que importa                                                              |
| Lint               | oxlint com regras de tipos (`.oxlintrc.json`) | Pega promessas soltas, `any`, `eval`, `dangerouslySetInnerHTML`, regex de controle, acessibilidade |
| Tipos              | TypeScript 6 estrito em todos os pacotes      | [ADR 0003](../adr/0003-typescript-estrito.md)                                                      |
| Testes             | Vitest + Testcontainers; `node --test`        | [ADR 0019](../adr/0019-testes.md). Os scripts de `scripts/` são testados sem dependências          |
| Lockfile           | `scripts/verificar-lockfile.mjs`              | Versão nova com menos de 7 dias ou pacote fora do registro bloqueia; o `npm ci` não confere        |
| Auditoria          | `npm audit --audit-level=high`                | Vulnerabilidade alta/crítica conhecida bloqueia, inclusive em dependência de desenvolvimento       |
| Segurança estática | Semgrep CE (PR, main, semanal)                | Injeção, XSS, segredos no código, workflows e Dockerfiles ([ADR 0023](../adr/0023-semgrep.md))     |
| Imagens            | Build Docker de cada serviço e da web         | O Dockerfile não quebra sem ninguém ver                                                            |
| Vulnerabilidades   | Trivy em cada imagem (PR, main e semanal)     | HIGH/CRITICAL com correção disponível barra ([ADR 0034](../adr/0034-trivy-nas-imagens.md))         |
| Pilha completa     | `docker compose --profile completo up --wait` | Imagem que constrói e não sobe (dependência faltando, migração, configuração) bloqueia             |

`lint`, `typecheck` e `test` compilam antes os pacotes e os serviços (`npm run compilar`). Eles exportam o
`dist`, de onde vêm os tipos e o código que os outros importam; os testes ponta a ponta, por exemplo, importam o
`app` de cada serviço. Sem essa compilação, num checkout limpo como o da CI, o lint com tipos enxergava `any` no
lugar dos tipos importados e o typecheck não achava os serviços. Cada comando compila de novo (cerca de meio
minuto): é o preço de cada um funcionar sozinho.

O `format:check` segue o `.gitignore` e o `.prettierignore`. Arquivo de cada pessoa, como o `.vscode/settings.json`
e o `.claude/settings.local.json`, fica no `.gitignore`: assim ele não entra no git e o `verificar` não depende dele.
O `.prettierignore` lista só arquivos gerados: saídas de build e de teste, o `package-lock.json` e o `drizzle/meta` das
migrações. Arquivo que o Prettier não sabe formatar, como `.sql` e imagens, já fica de fora sem estar na lista.

Regras de lint ligadas de propósito (não desligue sem ADR): `no-floating-promises`, `no-misused-promises`,
`no-explicit-any`, `no-eval`, `no-implied-eval`, `no-new-func`, `react/no-danger`, `react/jsx-no-script-url`.
Exceção pontual: comentário `// oxlint-disable-next-line <regra> -- motivo`.

Workflows em `.github/workflows`: ações fixadas por SHA, permissões mínimas (`contents: read`), sem segredos.
Dependabot semanal com espera de 7 dias e grupos (NestJS, Better Auth, Expo, Next/React, Drizzle, testes). Versões
maiores de TypeScript e PostgreSQL ficam de fora até avaliação
([dependências](../seguranca/dependencias.md#versões-maiores-que-exigem-avaliação)). Os alertas e as correções de
segurança do Dependabot estão ligados no repositório. Os PRs de correção não esperam os 7 dias, e a verificação
do lockfile pode recusá-los ([o que fazer](../seguranca/dependencias.md#correções-de-segurança-do-dependabot)).

## Semgrep

Decisão e limites: [ADR 0023](../adr/0023-semgrep.md). Qualquer achado barra o PR.

- **Achado de verdade**: corrija.
- **Falso positivo**: `// nosemgrep: <id-da-regra>` na linha de cima do código apontado, com o motivo num
  comentário logo acima. A exceção é revisada no PR. Não tire regra nem conjunto de regras sem ADR.
- **Rodar na sua máquina** (Docker), na raiz do repositório: copie o `docker run` do passo do workflow
  (`.github/workflows/seguranca-estatica.yml`). No Git Bash do Windows, ponha `MSYS_NO_PATHCONV=1` na frente.
- **Atualizar a versão** (o Dependabot não atualiza imagem de workflow):
  1. escolha uma versão com 7+ dias de publicada nas
     [versões do Semgrep](https://github.com/semgrep/semgrep/releases);
  2. pegue o digest da imagem `semgrep/semgrep` dessa versão no Docker Hub;
  3. troque versão e digest no workflow e deixe a CI rodar.
- **Limite conhecido**: parte das regras de Node não reconhece o módulo importado com o prefixo `node:`, que é
  a forma que o projeto usa. Por isso, comando de sistema só com argumentos em lista e sem shell.

## gitleaks

Varre o histórico inteiro do git atrás de segredos, no mesmo workflow do Semgrep. O repositório é público desde
17/12/2026: segredo que entrou num commit antigo continua visível, mesmo apagado depois. Motivo e limites:
[ADR 0022](../adr/0022-seguranca-da-ci.md). Qualquer achado barra o PR.

- **Achado de verdade**: o segredo já vazou. Troque-o (revogue e gere outro) **antes** de mexer no histórico, e
  avise o responsável. Reescrever o histórico não desfaz o vazamento.
- **Falso positivo**: uma exceção no `.gitleaks.toml`, limitada ao arquivo (`paths`) **e** ao valor ou à linha
  (`regexes`, com `condition = "AND"`), com o motivo num comentário. Não desligue regra.
- **Rodar na sua máquina** (Docker), na raiz do repositório: copie o `docker run` do passo do workflow. No Git Bash
  do Windows, ponha `MSYS_NO_PATHCONV=1` na frente e troque `$PWD` por `$(pwd -W)`.
- **Atualizar a versão**: como no Semgrep, versão com 7+ dias nas
  [versões do gitleaks](https://github.com/gitleaks/gitleaks/releases) e digest da imagem
  `ghcr.io/gitleaks/gitleaks` dessa versão.

## Trivy

Varre cada imagem que a CI constrói e, toda terça, as imagens da `main`. Decisão e limites:
[ADR 0034](../adr/0034-trivy-nas-imagens.md). Barra o PR com vulnerabilidade HIGH ou CRITICAL que tenha correção
disponível. O repositório é público, então o PR mostra só as contagens e o nome da imagem, nunca a lista
([SECURITY.md](../../SECURITY.md#vulnerabilidades-das-imagens)).

- **Ver a lista**: rode o Trivy na sua máquina (Docker), na raiz do repositório, depois de construir a imagem
  (`docker compose --profile completo build`, ou o `docker build` do workflow). No Git Bash do Windows, ponha
  `MSYS_NO_PATHCONV=1` na frente.

  ```sh
  docker run --rm -v /var/run/docker.sock:/var/run/docker.sock -v "$PWD/.trivyignore:/.trivyignore:ro" \
    aquasec/trivy:0.77.0@sha256:6c905f47039ccead7e05e9c452b9a880e02d5a410d7eb6b70fa71fd9f7f54a36 \
    image --scanners vuln --severity HIGH,CRITICAL --ignore-unfixed --ignorefile /.trivyignore \
    central-do-diretorado/identidade:local
  ```

  Depois do merge, quem tem escrita no repositório vê a lista completa na aba Security (ferramenta Trivy).

- **Corrigir**: atualize o pacote (`npm`, respeitando a [política de dependências](../seguranca/dependencias.md)) ou o
  digest da imagem base nos Dockerfiles.
- **CVE nova barrou um PR que não mexe nas imagens**: a base de vulnerabilidades muda todo dia, e a mesma imagem
  pode passar ontem e barrar hoje. Não desligue o check, não tire a varredura do job e não marque o PR para passar
  sem ele. Corrija num PR próprio, com a atualização do pacote ou da imagem base, e rebaseie o PR parado depois do
  merge. Se a correção existe mas ainda não dá para aplicar, a exceção com `exp:` e motivo vai nesse PR próprio
  (item abaixo). O PR original não carrega a correção nem a exceção: assim fica claro, no histórico, por que cada uma
  entrou.
- **CVE sem correção não barra**: o `--ignore-unfixed` só conta vulnerabilidade com correção publicada. A que ainda
  não tem correção aparece só na aba Security e não pede exceção.
- **Exceção** (último recurso), para quando a correção existe mas ainda não dá para aplicar: por exemplo, a imagem
  base `node:26-alpine` ainda não saiu com o pacote corrigido, ou a versão corrigida tem menos de 7 dias e a
  [política de dependências](../seguranca/dependencias.md) não a aceita. Uma linha no `.trivyignore`,
  `CVE-AAAA-NNNNN exp:AAAA-MM-DD # motivo: ...`, com a revisão a no máximo 6 meses. Depois da data, a CI volta a
  barrar. O `scripts/verificar-trivyignore.mjs` confere o formato.
- **Issue da varredura semanal**: etiqueta `vulnerabilidade-imagem`, com o total por severidade e o link para a aba
  Security. O total inclui a imagem do MinIO (serviço `registro` do `docker-compose.yml`), que só a varredura semanal
  olha: achado nela (categoria `imagem-registro` na aba Security) é o sinal para atualizar o digest à mão, com 7+
  dias. A própria varredura fecha a issue quando sai limpa. Para rodar à mão: aba Actions, workflow "Vulnerabilidades
  das imagens", "Run workflow".
- **Atualizar o Trivy**: a ação (`aquasecurity/trivy-action`, por SHA) o Dependabot atualiza. A versão do Trivy, não:
  escolha uma com 7+ dias nas [versões do Trivy](https://github.com/aquasecurity/trivy/releases) e troque o
  `version` nos dois passos de `.github/actions/varrer-imagem/action.yml` e a imagem do comando acima.

## Ao abrir um PR

Siga o checklist do modelo de PR (`.github/pull_request_template.md`).
