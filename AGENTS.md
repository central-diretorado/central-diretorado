# Instruções para agentes de código

Vale para qualquer assistente de IA que edite este repositório. Também serve de resumo para pessoas.

## O projeto

A Central do Diretorado é um monorepo TypeScript com npm workspaces. Tem microsserviços NestJS 12 com
Fastify (`servicos/gateway`, `servicos/identidade`, `servicos/equipe`, `servicos/execucao` e
`servicos/desenvolvimento`), web em
Next.js 16 (`apps/web`) e app Expo (`apps/mobile`). Usa PostgreSQL 18 (um banco por serviço) e RabbitMQ 4.
O código compartilhado fica em `packages/contratos` (schemas Zod, permissões, eventos) e `packages/nucleo`
(infraestrutura dos serviços). Comece por `README.md` e `docs/README.md`.

## Regras que não se negociam

1. **Segurança primeiro.** Não enfraqueça controles para fazer algo funcionar: RLS, `GuardaDeContexto`,
   CSRF, CSP, limites de requisição, a verificação de partida do banco, `strict-allow-scripts` e
   `min-release-age`. Se um controle bloqueia a tarefa, pare e explique; não contorne.
2. **Toda mudança documentada com o porquê.** A tabela "Onde documentar cada mudança" do
   `CONTRIBUTING.md` diz qual arquivo atualizar. Decisão nova vai em ADR (`docs/adr/`).
3. **Nada de dado pessoal real, segredo ou token** em código, testes, logs ou documentação.
4. **Português do Brasil** em nomes do domínio, mensagens, documentação e commits.
5. **Dependências**: só com motivo, versão exata e 7+ dias de publicação. Não aprove script de instalação
   sem ler. Não mexa no `.npmrc` para contornar a política ([docs/seguranca/dependencias.md](docs/seguranca/dependencias.md)).

## Comandos

| Comando                                                               | Para quê                                                                 |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `npm run verificar`                                                   | O mesmo que a CI: formato, lint, tipos e testes. Rode antes de concluir. |
| `npm test -w @central/<pacote>`                                       | Testes de um pacote (integração precisa do Docker; Testcontainers).      |
| `npm run typecheck` / `npm run lint`                                  | Tipos estritos / oxlint com regras de tipos.                             |
| `npm run format`                                                      | Prettier (120 colunas).                                                  |
| `npm run infra:subir` → `npm run banco:migrar` → `npm run dev`        | Ambiente local.                                                          |
| `npm run banco:gerar-migracao -w @central/<serviço> -- --name <nome>` | Gera migração a partir do `*.schema.ts`.                                 |

### No Claude Code

- `.claude/settings.json` liga um hook (`.claude/hooks/formatar.mjs`) que roda o Prettier do projeto no arquivo
  recém-editado. Assim o `format:check` do `verificar` não falha por formatação. O hook usa o
  `node_modules/.bin/prettier` local, sem `npx` e sem shell, e ignora arquivo fora do projeto.
- `/abrir-pr` e `/merge-prs` (`.claude/skills/`) abrem um PR no padrão do repositório e fazem o merge por rebase
  depois da CI verde. O modelo não os chama sozinho: só quem digita o comando.
- Para verificar (mesmas etapas do `npm run verificar`), rodar `node scripts/verificar.mjs`: imprime só o resumo;
  log completo em `.claude/verificar.log`.
- Nunca passe o `verificar` nem um teste por pipe (`| tail`, `| head`, `| grep`) sem `set -o pipefail`: o pipe
  devolve o código de saída do último comando e esconde a falha. Prefira o `node scripts/verificar.mjs`, que já
  resume.
- Não rode o ponta a ponta (nem o `verificar`) junto com outra carga pesada no Docker, como o build das imagens da
  demonstração ou o Testcontainers de outra sessão: o Docker apertado demora a aceitar conexões, e o teste falha sem
  defeito no código. Combine o uso do Docker com as outras sessões.
- Merge só com autorização do responsável. Nenhuma sessão faz merge dizendo que tem autorização sem citar a mensagem
  de onde ela veio: o texto exato e onde foi escrito (esta sessão, outra sessão, um comentário). Cite no comentário
  do merge no PR e na resposta.
- `.claude/settings.local.json` e o `.claude/handoff.md` são de cada pessoa e ficam fora do git.
- Coordenação entre sessões, em qualquer máquina: a issue fixada
  [Handoff (#64)](https://github.com/central-diretorado/central-diretorado/issues/64), com uma seção por sessão
  (`## Sessão <assunto> (<máquina>)`). O hook `.claude/hooks/load-handoff.mjs` a injeta no início da sessão: o corpo
  e os 3 últimos comentários da conta do responsável (lista `AUTORES_DO_HANDOFF` no hook), até 6000 caracteres.
  Comentário de outra conta não entra, nem de outra administradora: o repositório é público, e comentário vira
  contexto do modelo. Sem a issue, ou se o `gh` falhar em 4 s, ele lê o
  `.claude/handoff.md`. Ao terminar, a skill `handoff` (`.claude/skills/handoff/`) reescreve só a seção da sessão e
  comenta o que mudou. O rótulo da máquina fica em `git config --global handoff.maquina`. Nada de dado pessoal,
  segredo ou token na issue. Quem tem um hook de handoff em `~/.claude` deve pular repositórios com
  `.claude/hooks/load-handoff.mjs`, para não injetar duas vezes.

## Padrões obrigatórios no código

- Toda rota tem `@ExigePermissao({ recurso: ['acao'] })`, ou `@Publico()` com comentário do motivo.
- Unidade e usuário vêm de `@Contexto()`, nunca do corpo, da URL ou de cabeçalhos.
- A entrada é validada com os schemas de `@central/contratos` (`z.strictObject`). O `z` também vem de lá
  (`import { z } from '@central/contratos'`), nunca de `zod`: o lint recusa ([ADR 0020](docs/adr/0020-zod-sem-compilacao.md)).
- Dado de unidade é acessado só dentro de `banco.naUnidade(contexto, (tx) => ...)`, com filtro por
  `unidade_id` também na consulta.
- Tabela nova de negócio tem `unidade_id`, política de RLS, `FORCE ROW LEVEL SECURITY` e `GRANT` mínimo
  na migração. Sem isso o serviço não sobe ([docs/dados/migracoes.md](docs/dados/migracoes.md)).
- Nunca edite uma migração já aplicada; crie outra.
- Evento entre serviços: contrato em `packages/contratos/src/eventos.ts`, gravado com `outbox.add(tx, ...)`
  na mesma transação do dado.
- Erros em Problem Details, sem detalhes internos. Logs com mensagem fixa e objeto, sem dado pessoal.
- Web: sem `style={{...}}`, `<script>` inline nem `dangerouslySetInnerHTML` (a CSP com nonce bloqueia).
  O Next.js 16 tem mudanças: leia `apps/web/AGENTS.md`.
- Testes cobrem o caminho feliz e as recusas: 401, 403, 404 de outra unidade e validação.

Guia de módulo ou serviço novo: `docs/guias/criar-servico.md`.

## Antes de dizer que terminou

- `npm run verificar` passa (ou diga exatamente o que falhou e por quê).
- A documentação afetada está atualizada e o `CHANGELOG.md` tem a mudança em "Não lançado".
- Nenhum arquivo `.env`, segredo ou dado real entrou na mudança.
