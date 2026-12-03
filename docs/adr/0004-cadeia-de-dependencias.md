# 0004 — Defesas da cadeia de dependências

- Situação: Aceita
- Data: 2026-12-01

## Contexto

O maior risco recente no ecossistema JavaScript não foi o código próprio, e sim **pacotes sequestrados**:
em 2025, versões maliciosas de pacotes muito usados (caso "chalk/debug") e um verme que se espalhava por
scripts de instalação ("Shai-Hulud") infectaram milhares de projetos. Esses ataques costumam ser
descobertos e retirados do registro em horas ou poucos dias, e muitos usam scripts `postinstall`.

## Decisão

Configurado no `.npmrc` da raiz (comentado linha a linha):

- `min-release-age=7`: só instala versões publicadas há pelo menos **7 dias**.
- `strict-allow-scripts=true` + campo `allowScripts` no `package.json`: script de instalação de dependência
  só roda se for **revisado e aprovado**; dependência nova com script não revisado faz a instalação falhar.
  Hoje todos os scripts revisados estão **negados** (`esbuild`, `ssh2`, `cpu-features`, `protobufjs`):
  os pacotes funcionam sem eles.
- `allow-git=none` e `allow-remote=none`: nada de dependência apontando para git ou URL solta.
- `save-exact=true`: versões exatas no `package.json`; atualização só por PR do Dependabot (com espera
  de 7 dias, `cooldown`).
- CI: `npm ci` (lockfile exato) e `npm audit --audit-level=high` em todas as dependências. A "Revisão de
  dependências" em PR saiu em 2026-12-03, porque exige licença paga em repositório privado. O papel dela
  ficou com a auditoria, e os alertas e as correções de segurança do Dependabot avisam do que for descoberto
  depois ([ADR 0022](0022-seguranca-da-ci.md)).
- Antes do `npm ci`, a CI confere o lockfile (`scripts/verificar-lockfile.mjs`): versão nova com 7+ dias e cada
  pacote no endereço do registro. O `npm ci` não aplica o `min-release-age`; só o `npm install` aplica, quando
  escolhe a versão.
- Ações do GitHub fixadas por **SHA do commit**; imagens Docker fixadas por **digest**.
- Builds Docker com `--ignore-scripts`.

### Exceções (correção de segurança urgente)

Quando a correção de uma vulnerabilidade tem menos de 7 dias, abrimos exceção **pontual e registrada**
(`min-release-age-exclude[]=pacote` no `.npmrc`, com comentário do motivo e da verificação feita) depois de
verificar mantenedor, procedência e o diff. Processo: [seguranca/dependencias.md](../seguranca/dependencias.md).

## Alternativas consideradas

- `ignore-scripts=true` global: bloqueia também scripts legítimos de que precisemos no futuro e não
  documenta a revisão; a lista de permitidos é mais explícita.
- Sem idade mínima: recebe correções mais cedo, mas fica exposto exatamente na janela de maior risco.

## Consequências

- Correções chegam com até 7 dias de atraso (exceto as urgentes, pela exceção).
- `npx expo install --check` pode sugerir patches mais novos que 7 dias: espere a janela.
- Incluir dependência nova exige revisão (inclusive dos scripts de instalação dela).
