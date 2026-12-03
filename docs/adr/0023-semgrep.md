# 0023 — Análise estática de segurança com o Semgrep CE

- Situação: Aceita
- Data: 2026-12-03

## Contexto

O CodeQL saiu da CI porque, num repositório privado, exige licença paga do GitHub
([ADR 0022](0022-seguranca-da-ci.md)). A licença só existe nos planos Team e Enterprise, e a decisão foi não
contratar. Sem substituto, a análise estática de segurança (SAST) ficaria como lacuna.

O Semgrep Community Edition pode rodar aqui sem custo:

- o motor é LGPL-2.1, que não restringe o uso;
- as regras do registro do Semgrep têm licença própria, que permite usá-las "só para fins internos do próprio
  negócio". Proíbe redistribuí-las ou oferecê-las como serviço, o que não fazemos.

## Decisão

- Workflow `.github/workflows/seguranca-estatica.yml`, em PR, na main e toda semana (regra nova encontra problema
  antigo), com os conjuntos de regras do registro para:
  - TypeScript, JavaScript, Node, React e Next.js;
  - JWT e segredos no código;
  - workflows do GitHub, Dockerfile e Docker Compose;
  - OWASP Top 10 e auditoria de segurança.
- **Qualquer achado barra o PR.** A exceção é pontual: `// nosemgrep: <regra>` na linha de cima, com o motivo num
  comentário logo acima, revisada no PR como qualquer código.
- Imagem `semgrep/semgrep` fixada por digest, numa versão com 7+ dias, como as outras dependências
  ([ADR 0004](0004-cadeia-de-dependencias.md)).
- O container roda com o usuário do runner (não root), lê o código montado só para leitura e não manda telemetria
  (`--metrics=off`).

Na primeira análise, as 279 regras deram 3 achados:

- `scripts/dev.mjs` rodava o npm com shell no Windows. Agora roda pelo próprio Node, sem shell.
- O gateway e a identidade repassam o corpo de outra resposta (do serviço interno e do Better Auth). A regra é de
  XSS no Express, para texto do usuário renderizado como HTML. Aqui o corpo vem de dentro, com o content-type
  dele, e a API responde com CSP `default-src 'none'`. Ficaram como exceção comentada.

As regras de workflow também não conseguiam ler `${{ matrix.servico }}` colado no script do build das imagens. O
valor passou para variável de ambiente, que é a forma recomendada de evitar injeção em workflow.

## Alternativas consideradas

- **CodeQL com o GitHub Code Security**: análise de fluxo melhor, mas exige o plano Team e a licença
  ([ADR 0022](0022-seguranca-da-ci.md)). Decidido não contratar.
- **Opengrep** (fork do Semgrep): mesmo motor e licença, comunidade menor e regras próprias ainda em formação.
- **Regras de segurança no lint** (como o `eslint-plugin-security`): o projeto usa o oxlint, que já tem as regras
  de `eval` e de HTML perigoso. Não cobre workflows, Dockerfiles nem segredos.
- **Ficar sem SAST**: deixa a lacuna aberta.

## Consequências

- A CI ganha uma barreira contra padrões conhecidos de injeção, XSS, segredos no código, workflows inseguros e
  Dockerfiles. Custa cerca de um minuto e meio por execução.
- Cobre menos que o CodeQL. As lacunas estão em
  [controles](../seguranca/controles.md#lacunas-conhecidas-planejadas), e regras próprias para o prefixo `node:`
  ficam como melhoria:
  - o Semgrep CE analisa um arquivo de cada vez, sem seguir dado entre arquivos;
  - parte das regras de Node só reconhece o módulo importado sem o prefixo `node:`. Exemplo testado:
    `exec('ls ' + req.query.pasta)` é apontado com `require('child_process')` e passa com
    `require('node:child_process')`, que é a forma que o projeto usa.

- As regras vêm do registro do Semgrep a cada execução. Uma regra nova pode barrar código que já estava na main;
  a execução semanal mostra isso antes de um PR esbarrar.
- O Dependabot não atualiza imagem usada em workflow. A versão do Semgrep é atualizada à mão
  ([como](../guias/qualidade.md#semgrep)).
