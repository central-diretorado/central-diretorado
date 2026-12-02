# Primeiro acesso: criar uma unidade

Unidades não são criadas pela tela (autoatendimento desligado, [ADR 0007](../adr/0007-autenticacao-better-auth.md)).
Quem opera o sistema roda o script do serviço de identidade:

```bash
# serviço compilado (npm run servicos:compilar) e BANCO_URL da identidade configurado
npm run cli:criar-unidade -w @central/identidade -- --unidade "Unidade DEQ" --email diretora@exemplo.com --nome "Nome da Diretora"
```

O que acontece:

1. Cria a conta da diretora (se não existir) com uma senha aleatória que **ninguém conhece**.
2. Cria a unidade com ela no papel `diretora`.
3. Imprime um **link de uso único** (1 hora) para ela definir a própria senha.

Nenhuma senha passa pela linha de comando, pelo histórico do terminal ou por logs.
**O link é secreto**: envie direto para a diretora (não cole em grupo).

Link expirou? Gere outro (sem criar nada):

```bash
npm run cli:criar-unidade -w @central/identidade -- --email diretora@exemplo.com --somente-link
```

Em produção, rode o mesmo comando dentro do container da identidade (`node dist/scripts/criar-unidade.js ...`)
com as variáveis de produção. Depois disso, a diretora convida a equipe pela tela **Equipe e acessos**.
