---
name: handoff
description: Atualiza o handoff do projeto com só o contexto que a próxima sessão precisa. Publica na issue fixada "Handoff" (só a seção desta sessão, mais um comentário); se o gh falhar, reescreve o .claude/handoff.md. Use ao concluir uma tarefa, antes de um /clear, ou quando pedirem /handoff.
---

# Handoff

O hook `.claude/hooks/load-handoff.mjs` injeta o handoff no início de cada sessão (startup, /clear, compact): o
corpo da issue fixada "Handoff" e os 3 últimos comentários da conta do responsável, até 6000 caracteres. Cada linha
custa tokens em toda sessão futura, de todas as máquinas.

## 1. Máquina e issue

- Rótulo desta máquina: `git config --global --get handoff.maquina`. Vazio: pergunte um rótulo curto ao usuário
  (sem nome de pessoa nem de computador) e grave com `git config --global handoff.maquina <rótulo>`.
- Issue: `gh issue list --state open --limit 100 --json number,title,isPinned`. Vale a aberta, fixada e com o título
  `Handoff`. Se não houver, ou se o `gh` falhar (sem login, sem rede), vá para o passo 3. Não crie a issue sem o
  usuário pedir.

## 2. Na issue

1. Leia o corpo **logo antes de editar**, porque outra sessão pode tê-lo mudado:
   `gh issue view N --json body --jq .body > <scratchpad>/corpo.md`.
2. Ache a sua seção: `## Sessão <assunto> (<máquina>)`. O assunto é a frente de trabalho. Se ela não existir, crie
   no fim do corpo.
3. Reescreva **só a sua seção**, com um script `node -e` que troca o trecho entre o título dela e o próximo `## `
   (ou o fim). O cabeçalho, as regras e as seções das outras sessões ficam byte a byte. Seção sua de frente
   encerrada pode ser apagada.
4. `gh issue edit N --body-file <scratchpad>/corpo-novo.md` e confira:
   `gh issue view N --json body --jq .body | diff - <scratchpad>/corpo-novo.md` (só pode sobrar linha em branco).
5. `gh issue comment N --body "<1 a 3 frases: o que mudou e o próximo passo>"`. O hook só injeta comentário da
   conta do responsável (`AUTORES_DO_HANDOFF` no hook); o de outra conta fica na issue, mas não chega à sessão.
   Comente com a conta do responsável (a do `gh`), senão a outra máquina não recebe o comentário.
6. Se existir um `.claude/handoff.md` antigo, junte na seção o que ainda vale e apague o arquivo.

Modelo da seção (até ~3 KB, para o corpo inteiro caber nos 6000 caracteres):

```markdown
## Sessão <assunto> (<máquina>)

- **Atualizado:** <AAAA-MM-DD>
- **Branches/PRs:** <#N `branch` (CI, rascunho, conflito, aguarda merge)>
- **Pendências:**
  1. <tarefa> — `<caminho>` — pronto quando: <critério>
- **Decisões:** <só as que não estão num ADR ou na documentação>
- **Armadilhas:** <o que já quebrou ou confundiu e como evitar>
```

A issue é lida por outras pessoas e máquinas: **nada de dado pessoal** (nomes, e-mails, telefones, dados de
consultoras ou clientes), segredo, token, valor de `.env` nem caminho da máquina. Caminhos, só relativos ao
repositório.

## 3. Sem a issue: `.claude/handoff.md`

Reescreva `.claude/handoff.md` (fora do git), com até ~50 linhas e 4 KB, nas seções Estado, Pendências (prioridade),
Decisões em vigor, Armadilhas e Comandos. Na próxima sessão com o `gh` funcionando, o passo 2.6 leva o conteúdo
para a issue.

## Regras

- **Reescrever, não acumular.** Parta do handoff atual e tire o que foi concluído ou deixou de valer.
- Só o que a próxima sessão precisa para continuar. O histórico fica no `git log` e nos comentários da issue.
- Sem código colado: cite caminhos, funções e comandos.
- Pendência é o que foi pedido ou ficou incompleto ou quebrado. Não invente roadmap.
- Sem pendências: escreva "Sem pendências" e mantenha só o estado, as decisões e as armadilhas.

Ao terminar, responda só: "Handoff atualizado (issue #N ou .claude/handoff.md) — pode dar /clear." e liste as
pendências em uma linha cada.
