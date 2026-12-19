# 0022 — Segurança da CI num repositório privado sem licença paga do GitHub

- Situação: Aceita
- Data: 2026-12-03

## Contexto

O repositório é privado, sem GitHub Advanced Security. Começou numa conta pessoal do GitHub e, desde 2026-12-03,
fica numa organização no plano gratuito (Free). Quando o GitHub Actions começou a rodar aqui, dois workflows da
base falharam em todo PR e push:

- **CodeQL**: a análise rodava, mas o envio dos resultados para o _code scanning_ era recusado, porque em
  repositório privado o recurso exige o GitHub Code Security. Rodar sem enviar, falhando no próprio job, também
  não serve. Sem essa licença, os
  [termos de uso do CodeQL](https://github.com/github/codeql-cli-binaries/blob/main/LICENSE.md) só permitem
  rodá-lo em CI sobre código aberto (com licença aprovada pela OSI). Como exemplo de código não aberto, citam
  justamente o de um repositório privado no GitHub.
- **Revisão de dependências** (`dependency-review-action`): também exige o GitHub Code Security em repositório
  privado.

O GitHub Code Security só é vendido nos planos GitHub Team e GitHub Enterprise. Para tê-lo, a organização
precisaria passar para um desses planos, além de contratar a licença.

O plano Free tem outro limite: repositório privado não tem proteção de branch nem rulesets (a API recusa; testado
em 2026-12-03, na conta pessoal e na organização). Na organização, isso exige o plano Team ou Enterprise. Sem essa
proteção, o GitHub não impede o merge de um PR com a CI vermelha nem o push direto na `main`.

Além disso, a auditoria da CI rodava `npm audit --omit=dev`, que ignora as dependências de desenvolvimento. O
[ADR 0004](0004-cadeia-de-dependencias.md) prevê `npm audit --audit-level=high` em todas.

## Decisão

- **CodeQL e revisão de dependências saem da CI**: os dois workflows foram apagados.
- **Auditoria de todas as dependências** (`npm audit --audit-level=high`), inclusive as de desenvolvimento.
  Ferramentas de build, de teste e de migração rodam na CI e na máquina de quem desenvolve, com acesso ao
  código. Vulnerabilidade alta ou crítica bloqueia o PR. As moderadas aceitas ficam registradas em
  [dependências](../seguranca/dependencias.md#riscos-aceitos).
- O papel da revisão de dependências, barrar no PR um pacote com vulnerabilidade alta ou crítica, fica com
  essa auditoria.
- **Alertas e correções de segurança do Dependabot** ligados nas configurações do repositório (não exigem
  licença paga). Eles cobrem o que a CI não vê: vulnerabilidade descoberta depois que o pacote entrou. A
  correção abre um PR sozinha, e ele passa pela CI como qualquer outro.
- **A análise estática de segurança (SAST) fica como lacuna registrada** até a escolha de um substituto, num PR
  próprio. Escolhido depois: o Semgrep CE ([ADR 0023](0023-semgrep.md)).
- **Repositório numa organização do GitHub, no plano Free e sem licença paga** (`central-diretorado`, desde
  2026-12-03). O acesso de cada pessoa é dado e tirado pela organização, e o projeto não depende da conta de quem
  o criou. Se um dia o custo se justificar, o plano pago e a licença são contratados na própria organização.

## Alternativas consideradas

- **Rodar o CodeQL sem enviar os resultados** e falhar o job quando houver achado: viola os termos de uso do
  CodeQL num repositório privado sem licença. Descartada.
- **Contratar o GitHub Code Security**: devolve o CodeQL, com os achados na aba de segurança, e a revisão de
  dependências. Exige organização no plano Team ou Enterprise, além da licença. Fica para quando o projeto
  justificar o custo.
- **Tornar o repositório público**: o _code scanning_ e a proteção de branch são gratuitos em repositório
  público, mas o código não é aberto. Descartada em 03/12/2026; adotada em 17/12/2026 por decisão do responsável
  (atualização no fim desta ADR).
- **Outra ferramenta de SAST de código aberto**, como o Semgrep CE (permitido em código privado): pode ocupar o
  lugar do CodeQL, com análise de fluxo mais limitada. Falta avaliar as regras, os falsos positivos e como fixar
  a versão, num PR próprio. Avaliado e adotado no [ADR 0023](0023-semgrep.md).
- **Manter `--omit=dev` na auditoria**: deixaria de fora justamente as ferramentas que rodam na máquina de quem
  desenvolve.
- **Deixar o repositório na conta pessoal**: no plano Free, os recursos que usamos são os mesmos, mas o acesso de
  cada pessoa ficaria preso à conta de quem criou o repositório.
- **Plano Team sem a licença**: daria proteção de branch e rulesets no repositório privado, cobrado por pessoa.
  Decidido não contratar por ora ([pendências](../requisitos/pendencias.md)).

## Consequências

- Nenhum PR fica vermelho por uma verificação que não teria como passar.
- **A CI verde e a revisão antes do merge valem por regra do projeto** ([CONTRIBUTING](../../CONTRIBUTING.md)),
  não por bloqueio do GitHub. Onde a documentação diz que uma verificação barra ou bloqueia o PR, quer dizer que
  ela fica vermelha e o PR não entra por essa regra. Hoje só quem administra a organização tem escrita no
  repositório; antes de dar escrita a outra pessoa, é preciso decidir sobre a proteção da `main`
  ([pendências](../requisitos/pendencias.md)).
- Os apps do GitHub instalados na conta pessoal deixaram de ver o repositório; a organização não tem nenhum. Para
  dar acesso a um app, instale-o na organização, só neste repositório e com a menor permissão possível.
- Sem SAST com análise de fluxo de dados (lacuna registrada em
  [controles](../seguranca/controles.md#lacunas-conhecidas-planejadas)), a defesa contra injeção, SSRF e XSS
  depende de:
  - lint: `no-eval`, `no-implied-eval`, `no-new-func`, `react/no-danger` e `react/jsx-no-script-url`;
  - TypeScript estrito;
  - validação com Zod;
  - testes de recusa;
  - revisão.
- As correções de segurança do Dependabot **não esperam** os 7 dias do `cooldown`, que vale só para atualização
  de versão. E o `npm ci` da CI não confere a idade das versões do lockfile: só o `npm install` confere, ao
  escolher a versão (testado em 2026-12-03 com o npm 11.20). Por isso a CI confere o lockfile antes de
  instalar e recusa versão com menos de 7 dias
  ([verificação do lockfile](../seguranca/dependencias.md#verificação-do-lockfile-na-ci)).
- As vulnerabilidades moderadas das ferramentas de desenvolvimento aparecem na auditoria e nos alertas. Não
  bloqueiam e estão registradas como riscos aceitos. Nos alertas, as de baixo impacto em dependência de
  desenvolvimento do npm podem ser fechadas sozinhas por uma regra pronta do GitHub, que passou a agir aqui depois
  da ida para a organização ([dependências](../seguranca/dependencias.md#correções-de-segurança-do-dependabot)).
- Para voltar ao CodeQL (com a licença, ou se o código for aberto), recupere o `codeql.yml` do histórico do git.
  Em repositório privado, o job precisa de `security-events: write` e `actions: read`.

## Repositório público (atualização de 17/12/2026)

Desde 17/12/2026 o repositório é **público**, por decisão do responsável. O código **não é aberto**: não há licença
de uso, e todos os direitos ficam reservados ([README](../../README.md#licença)). A alternativa "tornar o
repositório público", descartada acima, foi adotada por essa decisão; o motivo do descarte (o código não é aberto)
continua valendo para o CodeQL, que fica fora da CI.

O que muda (as configurações do GitHub abaixo foram ligadas em 17/12/2026):

- **Minutos do GitHub Actions:** gratuitos em repositório público.
- **Proteção da `main`:** passa a existir no plano Free. A regra "Proteção da main" (ruleset na branch padrão) exige
  PR, os 10 checks verdes (os jobs da CI, o Semgrep e o gitleaks) e proíbe push forçado e exclusão, sem lista de
  exceções: vale também para quem administra. Não exige um número mínimo de aprovações: a revisão continua pela regra
  do [CONTRIBUTING](../../CONTRIBUTING.md). Check novo na CI só bloqueia depois de entrar na lista da regra.
- **Branch apagada depois do merge** ("Automatically delete head branches", ligada em 19/12/2026): sem isso, as
  branches de PRs já mesclados se acumulavam no repositório (60 apagadas à mão nesse dia). Quem ainda tiver a branch
  local roda `git fetch --prune` e a apaga.
- **Secret scanning com push protection** do GitHub, gratuito em repositório público: recusa o push com segredo
  conhecido. Além disso, o **gitleaks** roda como job da CI, com o `.gitleaks.toml` do repositório, e vale também
  para PR de fork.
- **Workflows de fora:** a CI e o Semgrep rodam só em `pull_request` (nunca `pull_request_target` nem
  `workflow_run`), com `contents: read`, sem segredo e com `persist-credentials: false`: um PR de fork não recebe
  segredo nem escrita. Mesmo assim, toda execução vinda de fork espera aprovação de quem administra o repositório
  ("Require approval for all external contributors"), para ninguém usar os runners nem testar a CI sem revisão.
- **Issues e PRs ficam públicos:** continua valendo a regra de nada de dado pessoal, segredo ou caminho da máquina
  (a issue de handoff inclusive).
- **Hooks do Claude Code filtrados por autor:** qualquer conta comenta numa issue pública, e o hook de handoff
  injeta comentários no contexto do modelo. O hook do projeto e o global injetam só comentários de uma lista fixa
  de autores (hoje, só o responsável), nem de outro admin da organização, e nunca um comentário ocultado
  ([CLAUDE.md e AGENTS.md](../../AGENTS.md)).
- **Relato privado de vulnerabilidade** (Security → Report a vulnerability) passa a existir e é o canal do
  [SECURITY.md](../../SECURITY.md).
- **Histórico:** logo depois de abrir, o histórico inteiro foi varrido atrás de segredos (chave privada, token, credencial
  de nuvem, `.env`): nada encontrado. O gitleaks apontou 8 falsos positivos, todos valores públicos de propósito: o
  texto "troque-por-..." dos `.env.exemplo` e os hashes das senhas de desenvolvimento do RabbitMQ. Viraram exceções
  no `.gitleaks.toml`, cada uma presa ao arquivo e ao valor. Os e-mails de autor dos commits ficam visíveis; os próximos usam o endereço
  `noreply` do GitHub.
