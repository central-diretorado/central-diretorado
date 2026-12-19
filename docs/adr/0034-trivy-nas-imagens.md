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
por SHA não foi afetado. A v0.36.0 usada aqui é de depois do incidente, fixa a `setup-trivy` por SHA, e nenhum
segredo do repositório passa pelos jobs de varredura.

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
