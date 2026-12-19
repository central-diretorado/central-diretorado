# 0034 — Varredura de vulnerabilidades das imagens com o Trivy

- Situação: Aceita
- Data: 2026-12-19

## Contexto

As imagens dos serviços e da web levam o sistema Alpine da imagem base e as dependências npm de produção. O
`npm audit` da CI olha o lockfile, não a imagem: não vê os pacotes do sistema nem confirma o que de fato foi
copiado para ela. A [ADR 0011](0011-containers.md) deixou a varredura das imagens como pendência, e ela bloqueia a
importação de dados reais ([pendências](../requisitos/pendencias.md)).

O repositório é público ([ADR 0022](0022-seguranca-da-ci.md)). Log do Actions, resumo do job, anotação de PR e
issue ficam abertos para qualquer pessoa. Uma lista de vulnerabilidades com correção que as imagens ainda não
receberam mostra a quem quer atacar por onde começar.

## Decisão

- **Trivy** (Apache-2.0), pela `aquasecurity/trivy-action` fixada por SHA e com a versão do Trivy exata, as duas
  com 7+ dias ([ADR 0004](0004-cadeia-de-dependencias.md)). Os passos ficam numa ação composta,
  `.github/actions/varrer-imagem`, que a CI e a varredura semanal usam.
- **Barra só HIGH e CRITICAL com correção disponível** (`--ignore-unfixed`). Sem correção, não há o que fazer no
  PR; o alerta fica na aba Security.
- **Na CI**, cada job de imagem (`Imagens Docker` e `Imagem Docker da web`) varre a imagem que acabou de construir.
  Os nomes dos jobs não mudaram, então a varredura já faz parte dos checks obrigatórios da `main`.
- **Varredura semanal** (`.github/workflows/seguranca-imagens.yml`, terça às 04:43 UTC, e à mão pelo
  `workflow_dispatch`): constrói as imagens da `main` e aplica a mesma regra, sem barrar. Se houver HIGH ou CRITICAL
  com correção, abre uma issue, ou atualiza a que já está aberta, com o total de cada severidade e o link para a aba
  Security. Quando sai limpa, comenta "sem achados" e fecha a issue.
- **MinIO do registro imutável só na varredura semanal**, sem barrar: é imagem de terceiros, não construída aqui, e o
  digest dela é atualizado à mão (o Dependabot o ignora). HIGH ou CRITICAL com correção nela entra no total da issue e
  é o gatilho para atualizar o digest. A imagem é lida do serviço `registro` do `docker-compose.yml`, e a varredura
  falha se ela não estiver fixada por digest: o digest fica num lugar só.
- **Nada de lista em público.** O Trivy grava em arquivo; log e issue mostram só contagens. O SARIF completo, com
  todas as severidades, vai para a aba Security só no push na `main` e na varredura semanal, nunca no PR. A aba só
  aparece para quem tem escrita no repositório. Motivo para quem reporta e para quem contribui:
  [SECURITY.md](../../SECURITY.md#vulnerabilidades-das-imagens).
- **Exceções no `.trivyignore`**, uma por linha, com a data de revisão (`exp:`) e o motivo:
  `CVE-AAAA-NNNNN exp:AAAA-MM-DD # motivo: ...`. Depois da data, o Trivy volta a contar a vulnerabilidade e a CI
  barra. O `scripts/verificar-trivyignore.mjs`, testado na CI, recusa linha sem data, sem motivo ou com revisão a
  mais de 6 meses. A entrada `trivyignores` da ação não é usada porque ela imprime o arquivo no log; o Trivy lê o
  `./.trivyignore` sozinho.

A `trivy-action` e a `setup-trivy` tiveram as tags sobrescritas com um ladrão de credenciais em 19/03/2026
([GHSA-69fq-xp46-6x23](https://github.com/aquasecurity/trivy/security/advisories/GHSA-69fq-xp46-6x23)). Quem fixava
por SHA não foi afetado. A v0.36.0 usada aqui é de depois do incidente, e nenhum segredo do repositório passa pelos
jobs de varredura. Cadeia conferida em 19/12/2026, no `action.yaml` de cada uma, no SHA fixado:

| Peça                                                     | Fixada em                                                                 |
| -------------------------------------------------------- | ------------------------------------------------------------------------- |
| `aquasecurity/trivy-action` (usada pela ação composta)   | `ed142fd0673e97e23eac54620cfb913e5ce36c25` (v0.36.0; ver abaixo)          |
| `aquasecurity/setup-trivy` (chamada pela trivy-action)   | `3fb12ec12f41e471780db15c232d5dd185dcb514` (v0.2.6; ver abaixo)           |
| `contrib/install.sh` do Trivy (baixado pela setup-trivy) | commit `75c4dc0f45c5d7ffd05ae26df1e0c666787bdf2a` do `aquasecurity/trivy` |
| `actions/cache` e `actions/checkout` dentro das duas     | por SHA                                                                   |
| Binário do Trivy                                         | versão exata `v0.77.0` (01/12/2026)                                       |

Conferência das tags em 19/12/2026, com `git ls-remote` e a API do GitHub:

- `git ls-remote https://github.com/aquasecurity/setup-trivy refs/tags/v0.2.6` aponta direto para `3fb12ec…`;
- `git ls-remote https://github.com/aquasecurity/trivy-action refs/tags/v0.36.0` é uma tag anotada que aponta para
  `ed142fd…`;
- os dois commits aparecem como verificados no GitHub, com assinatura do `web-flow`. Isso prova que foram criados
  pela interface do GitHub por alguém com acesso ao repositório, não que o conteúdo é legítimo: o que garante o
  conteúdo é o SHA fixado, que não muda.

Se uma atualização da `trivy-action` passar a chamar a `setup-trivy` por tag, ela não entra: a varredura passa a
rodar pela imagem oficial `aquasec/trivy` fixada por digest, dentro da ação composta.

## Alternativas consideradas

- **Imagem do Trivy por digest num `docker run`**, como o Semgrep e o gitleaks: também imune a tag sobrescrita, mas
  o Dependabot não atualiza imagem usada em workflow, e a ação ele atualiza.
- **Grype** (Anchore): equivalente na detecção; o Trivy já era o citado na ADR 0011 e tem a ação com SARIF.
- **Docker Scout**: exige conta no Docker Hub e manda o inventário das imagens para fora.
- **Lista no log ou na issue**, que facilita a correção: descartada pelo repositório ser público.
- **Barrar também o que não tem correção**: deixaria PRs parados sem nada a fazer no código.

## Consequências

- Vulnerabilidade HIGH ou CRITICAL com correção, na imagem base ou numa dependência, barra o PR. Quem corrige vê só
  as contagens no PR e roda o Trivy localmente para ver a lista ([qualidade](../guias/qualidade.md#trivy)).
- A base de vulnerabilidades do Trivy é baixada a cada execução e muda todo dia: o mesmo commit pode passar hoje e
  barrar amanhã. É o objetivo, mas um PR pode ficar vermelho sem mudança no código dele.
- A versão do Trivy (`version` na ação composta) sobe à mão; a ação, o Dependabot atualiza.
- Uma exceção vencida barra todos os PRs até alguém revisá-la. É de propósito.
