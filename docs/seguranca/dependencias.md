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

## Pacotes que seguem o Expo SDK

O Expo SDK fixa a versão exata do React, do React DOM e do React Native (no `expo` 58.1.4: `react` e `react-dom`
19.3.0, `react-native` 0.88.2; a lista está em `node_modules/expo/bundledNativeModules.json`). O React Native traz o
renderizador do React já compilado com essa versão. Por isso o Dependabot ignora **todas** as atualizações de versão
desses três pacotes (regras `ignore` em `.github/dependabot.yml`), e eles sobem junto com o Expo SDK. Decidido em
03/12/2026, ao fechar o PR #6, que levava o `react` do app para 19.3.1 sem o Expo.

Os demais pacotes do Expo (`expo`, `expo-*`, `@expo/*` e `react-native-*`) recebem do Dependabot só **correções**.
Para eles, o SDK aceita só correções dentro da versão (faixas `~` no mesmo arquivo, como `~58.1.0` e `~4.31.0`), e
uma versão nova do próprio `expo` pode mudar essas faixas, o que o Dependabot não enxerga. Por isso versão menor ou
maior desses pacotes, inclusive do `expo`, vem na atualização do Expo feita à mão. Decidido em 03/12/2026, depois do
PR #27: o `expo` 58.1.0 mudou as faixas de dois módulos, e foi preciso conferir à mão que o PR as acompanhava.

Até uma correção do `expo` muda as faixas. Em 21/12/2026, o PR #106 do Dependabot levava o `expo` de 58.1.1 para
58.1.3, mas esse `expo` espera o `expo-router` ~58.1.0 (versão menor), o `react-native` 0.88.2 e o
`react-native-screens` ~4.31.0 (versão menor). Pelas regras acima, o Dependabot não podia trazer nenhum dos três. O PR
passou nos 10 checks da CI, que não compara as versões com o SDK, e só o `npx expo install --check` acusou a diferença.
Por isso **todo PR do grupo `expo` do Dependabot** passa pelo `npx expo install --check` antes do merge. Se o check
acusar a diferença, o PR é fechado e o Expo é atualizado à mão, como foi o #106.

A web também declara `react` e `react-dom`, mas o App Router roda o React que vem dentro do Next
(`next/dist/compiled`). Correções do React na web chegam pela atualização do `next`, que o Dependabot continua
abrindo. O `@types/react` também continua, porque o Expo não fixa a versão dele.

Como atualizar (SDK novo, ou versão menor do `expo` dentro do mesmo SDK): em `apps/mobile`, rode
`npx expo install expo@<versão>` e depois `npx expo install --fix`, que alinha os pacotes à versão do Expo. Ponha a
mesma versão de `react` e `react-dom` na web e rode `npm run verificar`.

O `--check` e o `--fix` consultam a lista do Expo na internet, que segue a versão mais nova do SDK, às vezes com
menos de 7 dias e por isso recusada pelo `min-release-age`. Nesse caso, compare só com o `expo` instalado, rodando
`EXPO_OFFLINE=1 npx expo install --check` em `apps/mobile`. Ponha as versões que ele pedir com
`npm install -w apps/mobile --save-exact <pacote>@<versão>` e rode o check de novo até ele aceitar. A diferença que
sobrar para a lista da internet fica para a próxima atualização, quando essas versões tiverem 7 dias.

O Expo publica uma correção a cada 4 a 6 dias, então a lista da internet quase sempre fica à frente do que os 7 dias
deixam instalar. Por isso a atualização está pronta quando o check offline aceita o `expo` mais novo com 7 dias, e não
quando passa o check online. Em 26/12/2026, por exemplo, esse `expo` era o 58.1.4, e o 58.1.5, de 22/12, ainda não
tinha os 7 dias.

**PRs de segurança desses pacotes.** As regras `ignore` acima valem para atualização de versão. Nas correções de
segurança, o Dependabot só respeita um `ignore` que tenha `versions`: a regra só por nome e o `update-types` não as
barram (código do dependabot-core, `common/lib/dependabot/config/ignore_condition.rb`, lido em 19/12/2026; a
documentação do GitHub diz isso só do `update-types`). Então um PR de segurança pode chegar para qualquer pacote desta
seção, e vai direto para a primeira versão corrigida, que pode furar o que o SDK aceita:

- **`react`, `react-dom` ou `react-native`:** não faça o merge do PR. A versão tem de ser a exata do SDK. Veja se a
  falha atinge o app ou a web e se a correção chega por uma versão do Expo ou do Next; atualize como descrito acima,
  feche o PR e registre o risco em [riscos aceitos](#riscos-aceitos) enquanto a correção não chega.
- **Demais pacotes do Expo:** antes do merge, rode `npx expo install --check` em `apps/mobile` na branch do PR. Se ele
  apontar versão fora da faixa `~` do SDK, feche o PR e faça a atualização do Expo à mão (acima), ou registre o risco
  até o SDK aceitar a versão corrigida.

Se o alerta de um desses pacotes ficar sem PR, siga o "Alerta sem PR" em
[Correções de segurança do Dependabot](#correções-de-segurança-do-dependabot).

## Imagem do MinIO

O registro imutável fora de produção (ambiente local, testes e demonstração) usa o MinIO compilado pela Chainguard
(`cgr.dev/chainguard/minio`, [ADR 0032](../adr/0032-pedidos-de-titulares.md)). A Chainguard só mantém a etiqueta
`latest`, recompilada todo dia. O Dependabot propunha o digest do dia, e o `cooldown` não segura isso (o PR #104 trouxe
um digest de horas). Por isso o `.github/dependabot.yml` ignora essa imagem, e a atualização é manual. Decidido em
19/12/2026.

- **Fonte única:** o digest fica só no serviço `registro` do `docker-compose.yml` (o `registro-preparar` usa o mesmo).
  Os testes da identidade e o ponta a ponta leem de lá (`scripts/imagem-do-registro.mjs`), e o `npm run test:scripts`
  falha se as duas linhas do compose divergirem ou se o `servidor-s3.ts` voltar a fixar uma imagem própria.
- **Quando atualizar:** quando a varredura semanal do Trivy apontar falha HIGH ou CRITICAL com correção na imagem do
  registro (só relatório, na aba Security; não barra a CI).
- **Como:** escolha na lista do registro (as etiquetas `sha256-*.sig`) um build com **7+ dias**, da mesma variante (não
  a `-dev`), e pegue o digest do manifesto `linux/amd64`. Rode o Trivy nele e confira que a falha sumiu e que nenhuma
  nova com correção apareceu. Troque o digest nas duas linhas do compose e rode a integração da identidade, que
  confere o bloqueio contra alteração e apagamento.

## Verificação do lockfile na CI

O npm só aplica a idade mínima quando **escolhe** uma versão (`npm install`). O `npm ci` instala o que o lockfile
manda, sem conferir a data (testado em 2026-12-03 com o npm 11.20). Por isso a CI roda
`scripts/verificar-lockfile.mjs` antes de instalar. Ele compara o lockfile com o da base e recusa:

- versão que entrou no lockfile com menos de 7 dias de publicada (a data vem do registro do npm). As exceções do
  `.npmrc` passam;
- pacote cujo endereço não é o do registro do npm para aquele nome e versão: um lockfile adulterado pode apontar
  um pacote para o arquivo de outro.

Se o registro não responder, a verificação falha em vez de deixar passar. Para rodar na sua máquina, contra a
main: `npm run dependencias:verificar` (ou `npm run dependencias:verificar -- <commit-base>`).

## Correções de segurança do Dependabot

Os alertas e as correções de segurança do Dependabot estão ligados nas configurações do repositório
([ADR 0022](../adr/0022-seguranca-da-ci.md)). Quando sai a correção de uma vulnerabilidade num pacote do
projeto, o Dependabot abre um PR sozinho. Esse PR **não espera** os 7 dias do `cooldown`, que vale só para
atualização de versão, então a verificação do lockfile pode recusá-lo. Nesse caso:

1. Sem urgência: espere a versão completar 7 dias e rode a CI do PR de novo ("Re-run all jobs" na execução).
2. Vulnerabilidade alta ou crítica que não pode esperar: faça a verificação da exceção (seção abaixo) e
   registre a exceção no `.npmrc` no mesmo PR.

PR de pacote do Expo tem mais um passo antes do merge (`npx expo install --check`), e o de `react`, `react-dom` ou
`react-native` não entra: veja [Pacotes que seguem o Expo SDK](#pacotes-que-seguem-o-expo-sdk).

**Alerta sem PR.** Quando a versão corrigida de uma dependência indireta está fora da faixa que o pacote acima dela
aceita, o Dependabot procura uma versão desse pacote que aceite a correção. Se não houver, ele não abre PR e mostra no
alerta o erro "Dependabot cannot update ... to a non-vulnerable version". Nesse caso:

1. Rode `npm explain <pacote>@<versão>` para ver quem traz a versão vulnerável e se ela vai para produção (`dev` no
   lockfile não entra na imagem).
2. Se a falha atinge o projeto e não pode esperar, force a versão corrigida em `overrides` no `package.json` da raiz,
   como no `cross-spawn` (seção abaixo), e rode `npm run verificar`. Versão maior forçada pode quebrar o pacote que a
   traz: confira se ele funciona com ela.
3. Senão, registre em [riscos aceitos](#riscos-aceitos), com o motivo e quando revisar.

Os 5 alertas abertos em 19/12/2026 (minimatch, glob e esbuild) são todos desse caso e estão nos riscos aceitos.

**Alertas fechados sozinhos.** Uma regra pronta do GitHub fecha, sem ninguém agir, alerta de baixo impacto
(consumo de recurso, lógica, exposição de informação) em dependência de desenvolvimento do npm. Ela passou a agir
aqui depois da ida para a organização: em 2026-12-03 fechou o alerta do glob (CWE-400, só nos testes). O alerta
fechado assim fica entre os fechados, com o motivo de dispensa automática, pode reabrir sozinho se a dependência
passar a ir para produção e continua no `npm audit`. Ao revisar os [riscos aceitos](#riscos-aceitos), olhe também
esses alertas. A regra fica em Settings → Advanced Security → Dependabot rules (GitHub presets).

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

Exceções vigentes: nenhuma.

A última foi a do `cross-spawn`, de 2026-12-01 a 2026-12-08, para instalar antes dos 7 dias as correções de injeção
de comando no Windows (GHSA-ghv9-86vm-4v8m, crítica, e GHSA-w3gc-668g-rf8f, alta). O `overrides` do `package.json`
continua forçando a 7.1.2, porque os três pacotes que dependem do `cross-spawn` pedem `^7.0.6`, faixa que ainda
aceita as versões vulneráveis. Quando sair outra correção, a versão do `overrides` muda à mão.

O `overrides` também força o `plist` 5.0.1 desde 21/12/2026: um alerta alto no `plist` abaixo de 5.0.1 fazia o
`npm audit` da CI barrar todo PR. Ele vem só da ferramenta de configuração do app (`@expo/config-plugins` → `xcode`
→ `simple-plist`, que pede `^3.0.5`), não das imagens nem do app no aparelho. A correção é uma versão maior, que só
tem ESM; o `simple-plist` a carrega com `require`, o que o Node 26 aceita (conferido gerando e lendo um plist, e com
`npx expo config --type introspect`). Tire a regra quando o `simple-plist` ou o `xcode` pedirem o `plist` 5. Se o
build do app (`expo prebuild` ou EAS) falhar ao ler um plist, o primeiro suspeito é este `overrides`.

## Imagens de produção: só o que o serviço alcança

O better-auth, que vem pelo `@central/contratos`, declara como dependências opcionais (peer opcional) o `next`, o
`react`, o `react-dom`, o `vitest` e o `drizzle-kit`, e o `@better-auth/expo` da identidade declara o ecossistema do
Expo. Quando um pacote opcional já está no lockfile, o npm o instala para satisfazê-la. No monorepo, todos estão: o
Next.js pela web, o Expo pelo app, o vitest e o drizzle-kit pelos testes e migrações. O `npm ci --omit=dev` mantém
esses pacotes, e nem `--omit=peer` nem `npm prune` os tiram (testado em 19/12/2026 com o npm 11).

Por isso, no estágio de dependências de produção do `servicos/Dockerfile`, o `scripts/podar-dependencias.mjs` apaga
tudo o que o `@central/contratos`, o `@central/nucleo` e o serviço não alcançam pelas dependências obrigatórias:
`dependencies`, `optionalDependencies` instaladas e `peerDependencies` sem `optional` no `peerDependenciesMeta`. Se
faltar uma dependência obrigatória, o build falha. Na simulação de 19/12/2026, o `node_modules` da equipe caiu de
553 MB para 66 MB, e o da identidade de 919 MB para 67 MB.

Um pacote que o serviço carregue só por um peer opcional sai da imagem, e o serviço não sobe. O job "Pilha completa
sobe" da CI pega esse caso. A correção é declarar o pacote em `dependencies` do workspace que o usa.

## Riscos aceitos

| Pacote (via)                              | Severidade | Por que aceito                                                                                                                                                                                                                                                                                                                                    | Revisar quando                |
| ----------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| esbuild 0.18 (drizzle-kit → @esbuild-kit) | moderada   | A falha só existe com o servidor de desenvolvimento do esbuild (`serve`) ligado, e nada no projeto o liga. O drizzle-kit é ferramenta de geração de migração e roda só na máquina de quem desenvolve. Desde 19/12/2026 não entra mais na imagem de produção dos serviços ([imagens de produção](#imagens-de-produção-só-o-que-o-serviço-alcança)) | drizzle-kit 1.x estável       |
| minimatch (expo → @expo/fingerprint)      | moderada   | Ferramenta de build do app; não roda em produção nem no aparelho                                                                                                                                                                                                                                                                                  | próxima versão do Expo SDK    |
| glob, minimatch (testcontainers)          | moderada   | Só nos testes (dependência do Testcontainers); não vai para produção                                                                                                                                                                                                                                                                              | próximo Testcontainers        |
| minimatch 11.0.9 (@nestjs/cli)            | baixa      | Ferramenta de compilação dos serviços (`devDependencies`); o lockfile a marca `dev`, então não entra na imagem de produção                                                                                                                                                                                                                        | próxima versão do @nestjs/cli |

## Scripts de instalação revisados

Todos negados no campo `allowScripts` (os pacotes funcionam sem eles): `esbuild` (verificação do binário),
`ssh2` e `cpu-features` (compilação opcional, usados só pelo Testcontainers), `protobufjs` (aviso de versão).
