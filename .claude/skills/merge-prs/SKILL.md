---
name: merge-prs
description: Faz o merge (rebase) de um ou mais PRs do central-diretorado na ordem dada, esperando a CI ficar verde antes de cada um e parando na primeira CI vermelha. Uso /merge-prs 35 36 37.
disable-model-invocation: true
---

# Merge de PRs em ordem

PRs, nesta ordem: **$ARGUMENTS**

O repo é `central-diretorado/central-diretorado` e o `gh` o infere pelo remote, então não defina `R=`. A `main` não tem proteção de branch (plano Free), por isso a CI verde é conferida aqui, antes de cada merge. Nunca use `--admin` nem `--auto`.

Para cada PR `<n>`, um de cada vez:

1. **Estado:** `gh pr view <n> --json number,title,state,isDraft,baseRefName,headRefName`. Se não estiver `OPEN` ou se for draft, pare e informe.
2. **Base:** se `baseRefName` não for `main` (PR empilhado sobre um que acabou de entrar):
   `gh pr edit <n> --base main` e depois
   `git fetch origin && git switch <head> && git rebase --onto origin/main origin/<base-antiga> && git push --force-with-lease`.
   Se houver conflito: `git rebase --abort`, pare e mostre os arquivos.
3. **Atualizado com a main:** se `git merge-base --is-ancestor origin/main origin/<head>` falhar, rode `gh pr update-branch <n> --rebase`, para que a CI teste o que de fato vai entrar. Se houver conflito, pare.
4. **CI:** `gh pr checks <n> --watch --fail-fast`.
   - Saída diferente de 0, ou "no checks reported": **pare aqui e não faça merge deste PR nem dos seguintes.** Mostre o check que falhou (`gh pr checks <n>`) e a causa (`gh run view <run-id> --log-failed | tail -60`).
5. **Merge:** `gh pr merge <n> --rebase --match-head-commit <sha>`, com o SHA **completo** do commit que a CI testou (`gh pr view <n> --json headRefOid -q .headRefOid`; SHA curto dá erro). Não apague a branch: os PRs empilhados dependem dela no passo 2.
6. **Main local:** `git fetch origin main:main`. Se a `main` estiver em checkout, use `git pull --ff-only`. Não mexa em alterações não commitadas.

Ao terminar, responda com uma linha por PR: `#<n> <título> — mergeado | parado: <motivo>`. Mostre também o que ficou sem merge.
