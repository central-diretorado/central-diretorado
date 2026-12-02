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

## Correção de segurança urgente (exceção à idade mínima)

Quando `npm audit` aponta vulnerabilidade alta/crítica e a correção tem menos de 7 dias:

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

## Scripts de instalação revisados

Todos negados no campo `allowScripts` (os pacotes funcionam sem eles): `esbuild` (verificação do binário),
`ssh2` e `cpu-features` (compilação opcional, usados só pelo Testcontainers), `protobufjs` (aviso de versão).
