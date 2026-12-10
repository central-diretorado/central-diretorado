---
name: abrir-pr
description: Abre um PR no central-diretorado com o trabalho atual — branch, npm run verificar, commit em pt-BR, push, PR no modelo do repo e acompanhamento da CI. Não faz merge. Uso /abrir-pr [assunto].
disable-model-invocation: true
---

# Abrir PR

Assunto (opcional): $ARGUMENTS

O repo é `central-diretorado/central-diretorado` e o `gh` o infere pelo remote, então não defina `R=`.

1. **Branch:** confira com `git branch --show-current` e `git status --short`. Se estiver na `main`, crie `git switch -c <tipo>/<assunto-curto>`, com tipo `funcionalidade`, `correcao`, `seguranca` ou `docs`.
2. **Documentação (AGENTS.md):** o `CHANGELOG.md` tem a mudança em "Não lançado", a documentação afetada segue a tabela do `CONTRIBUTING.md` e uma decisão nova ganhou ADR em `docs/adr/`. Se faltar algo, complete antes de seguir.
3. **Verificar:** rode `npm run verificar`. Se falhar, pare e diga o passo e o motivo. Não abra o PR vermelho.
4. **Stage explícito:** `git add <arquivos da tarefa>`, nunca `git add -A` nem `git add .`. Não entram `.env`, segredos, dados reais, `.claude/` (a menos que a tarefa seja nele) nem arquivos fora da tarefa. Confira com `git diff --cached --stat`.
5. **Commit em pt-BR**, com o assunto no padrão do histórico ("Adiciona…", "Corrige…", "Força…"), até 72 caracteres, e o porquê no corpo. A identidade git não está configurada: reutilize a do último commit.
   `git -c user.name="$(git log -1 --format=%an)" -c user.email="$(git log -1 --format=%ae)" commit -F <msg no scratchpad>`
   Termine a mensagem com a linha de atribuição indicada pelo sistema.
6. **Push:** `git push -u origin HEAD`.
7. **PR:** `gh pr create --base main --title "<assunto>" --body-file <corpo no scratchpad>`, seguindo `.github/pull_request_template.md`:
   - `## O que muda`: o que muda, a linha **Por quê:** e o link do ADR, se houver;
   - checklist: marque `[x]` só o que foi conferido; o que não se aplica leva "(não se aplica)";
   - `## Como testar`: passos reproduzíveis;
   - no fim, a linha de atribuição de PR indicada pelo sistema.
8. **CI:** rode `gh pr checks <n> --watch --fail-fast` em segundo plano. Se ficar vermelha, mostre a causa (`gh run view <run-id> --log-failed | tail -60`) e proponha a correção.

Responda com o link do PR e o estado da CI. **Não faça merge**: isso é o `/merge-prs`.
