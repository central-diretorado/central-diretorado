# Dependências (cadeia de suprimentos)

Decisão e motivos: [ADR 0004](../adr/0004-cadeia-de-dependencias.md).

## Incluir uma dependência nova

1. Precisa mesmo? Prefira o que o Node, o NestJS ou um pacote já instalado oferecem.
2. Verifique: mantenedores, atividade, downloads, se tem **script de instalação**, quantas dependências traz.
3. `npm install pacote@versao -w <workspace>` — a versão precisa ter **7+ dias** (o npm recusa as mais novas).
4. Se a instalação falhar por script não revisado: leia o script (`node_modules/<pacote>/package.json`,
   campo `scripts`). Se o pacote funciona sem ele: `npm deny-scripts <pacote>`. Se é indispensável:
   `npm approve-scripts <pacote>` (aprovação fixada na versão) e explique no PR.
5. PR com o motivo da dependência.

## Versões maiores que exigem avaliação

O Dependabot ignora a **versão maior** destes pacotes (regras `ignore` em `.github/dependabot.yml`). Correções
e versões menores continuam chegando normalmente. Decidido em 02/12/2026, ao fechar os PRs #9 e #3.

| Pacote                       | Por que não atualizar sozinho                                                                                                                                                                                                                                                          | Como atualizar                                                                                                                        |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript (6 → 7)           | O `@nestjs/schematics` exige `typescript ^6` e o `@nestjs/cli` 12 compila com o próprio TypeScript 6. O 7 é a reescrita nativa do compilador, com outra API para as ferramentas.                                                                                                       | Quando NestJS, Next e Expo suportarem o 7: atualizar em todos os workspaces de uma vez, rodar `npm run verificar` e registrar em ADR. |
| PostgreSQL (imagem, 18 → 19) | O formato dos dados muda entre versões maiores: um volume existente não sobe na versão nova sem `pg_upgrade` ou dump e restauração. A versão também está fixada nos testes (`preparar-ambiente.ts`, `preparar-banco.ts`, `preparar-infraestrutura.ts`), que o Dependabot não atualiza. | Plano de migração com backup e **teste de restauração**; compose e as três preparações de teste no mesmo PR; ADR.                     |

Para atualizar um deles, remova a regra `ignore` no mesmo PR da atualização.

## Correções de segurança do Dependabot

Os alertas e as correções de segurança do Dependabot estão ligados nas configurações do repositório
([ADR 0022](../adr/0022-seguranca-da-ci.md)). Quando sai a correção de uma vulnerabilidade num pacote do
projeto, o Dependabot abre um PR sozinho. Esse PR **não espera** os 7 dias do `cooldown`, que vale só para
atualização de versão. E a CI não confere a idade das versões do lockfile: o `npm ci` instala o que está
travado, e só o `npm install` aplica a idade mínima, quando escolhe a versão. Antes de aprovar:

1. Veja quando a versão nova foi publicada: `npm view pacote time --json`.
2. Com 7 dias ou mais, revise como qualquer atualização.
3. Com menos de 7 dias, espere completar a semana. Se a vulnerabilidade for alta ou crítica e não puder
   esperar, faça a verificação da exceção (seção abaixo) e registre a exceção no mesmo PR.

## Correção de segurança urgente (exceção à idade mínima)

Quando `npm audit` ou um alerta do Dependabot aponta vulnerabilidade alta/crítica e a correção tem menos de 7
dias:

1. Leia o alerta (GHSA) e confirme a versão corrigida.
2. Verifique a versão nova: mesmo(s) mantenedor(es) de antes? Dependências ou scripts novos?
   Diff do pacote (`npm pack pacote@antiga pacote@nova` e `diff -r`) coerente com a correção?
3. Adicione ao `.npmrc`, com comentário (data, alerta, o que foi verificado):
   `min-release-age-exclude[]=pacote`, e force a versão em `overrides` no `package.json` da raiz.
4. `npm update pacote` e confirme com `npm ls pacote --all` e `npm audit`.
5. Remova a exceção quando a versão passar dos 7 dias.

Exceções vigentes:

| Pacote      | Versão | Motivo                                                       | Desde      |
| ----------- | ------ | ------------------------------------------------------------ | ---------- |
| cross-spawn | 7.1.0  | GHSA-ghv9-86vm-4v8m (crítica: injeção de comando no Windows) | 2026-12-01 |

## Riscos aceitos

| Pacote (via)                              | Severidade | Por que aceito                                                                                               | Revisar quando             |
| ----------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------ | -------------------------- |
| esbuild 0.18 (drizzle-kit → @esbuild-kit) | moderada   | Só ferramenta de geração de migração em desenvolvimento; não sobe servidor do esbuild; não vai para produção | drizzle-kit 1.x estável    |
| minimatch (expo → @expo/fingerprint)      | moderada   | Ferramenta de build do app; não roda em produção nem no aparelho                                             | próxima versão do Expo SDK |
| glob, minimatch (testcontainers)          | moderada   | Só nos testes (dependência do Testcontainers); não vai para produção                                         | próximo Testcontainers     |

## Scripts de instalação revisados

Todos negados no campo `allowScripts` (os pacotes funcionam sem eles): `esbuild` (verificação do binário),
`ssh2` e `cpu-features` (compilação opcional, usados só pelo Testcontainers), `protobufjs` (aviso de versão).
