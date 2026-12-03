# 0022 — Segurança da CI num repositório privado sem licença paga do GitHub

- Situação: Aceita
- Data: 2026-12-03

## Contexto

O repositório é privado e pertence a uma conta pessoal do GitHub, sem GitHub Advanced Security. Quando o GitHub
Actions começou a rodar aqui, dois workflows da base falharam em todo PR e push:

- **CodeQL**: a análise rodava, mas o envio dos resultados para o _code scanning_ era recusado, porque em
  repositório privado o recurso exige o GitHub Code Security. Rodar sem enviar, falhando no próprio job, também
  não serve. Sem essa licença, os
  [termos de uso do CodeQL](https://github.com/github/codeql-cli-binaries/blob/main/LICENSE.md) só permitem
  rodá-lo em CI sobre código aberto (com licença aprovada pela OSI). Como exemplo de código não aberto, citam
  justamente o de um repositório privado no GitHub.
- **Revisão de dependências** (`dependency-review-action`): também exige o GitHub Code Security em repositório
  privado.

O GitHub Code Security só é vendido nos planos GitHub Team e GitHub Enterprise. Para tê-lo, seria preciso mover
o repositório para uma organização paga.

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

## Alternativas consideradas

- **Rodar o CodeQL sem enviar os resultados** e falhar o job quando houver achado: viola os termos de uso do
  CodeQL num repositório privado sem licença. Descartada.
- **Contratar o GitHub Code Security**: devolve o CodeQL, com os achados na aba de segurança, e a revisão de
  dependências. Exige organização no plano Team ou Enterprise, além da licença. Fica para quando o projeto
  justificar o custo.
- **Tornar o repositório público**: o _code scanning_ é gratuito em repositório público, mas o código não é aberto.
  Descartada.
- **Outra ferramenta de SAST de código aberto**, como o Semgrep CE (permitido em código privado): pode ocupar o
  lugar do CodeQL, com análise de fluxo mais limitada. Falta avaliar as regras, os falsos positivos e como fixar
  a versão, num PR próprio. Avaliado e adotado no [ADR 0023](0023-semgrep.md).
- **Manter `--omit=dev` na auditoria**: deixaria de fora justamente as ferramentas que rodam na máquina de quem
  desenvolve.

## Consequências

- Nenhum PR fica vermelho por uma verificação que não teria como passar.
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
  bloqueiam e estão registradas como riscos aceitos.
- Para voltar ao CodeQL (com a licença, ou se o código for aberto), recupere o `codeql.yml` do histórico do git.
  Em repositório privado, o job precisa de `security-events: write` e `actions: read`.
