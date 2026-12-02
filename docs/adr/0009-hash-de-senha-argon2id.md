# 0009 — Hash de senha com Argon2id

- Situação: Aceita
- Data: 2026-12-01

## Contexto

O padrão do Better Auth é scrypt com parâmetros abaixo do recomendado pela OWASP para scrypt. Se o banco
vazar, o custo do hash é o que separa as senhas do atacante.

## Decisão

Argon2id (primeira recomendação da OWASP Password Storage Cheat Sheet) via `@node-rs/argon2`, com o mínimo
recomendado: **19 MiB de memória, 2 iterações, paralelismo 1**. Configurado no Better Auth
(`emailAndPassword.password.hash/verify`), código em `servicos/identidade/src/acesso/senha.ts`. O pacote usa
binário pré-compilado (sem script de instalação).

## Consequências

- Cada login custa ~19 MiB e alguns milissegundos de CPU; o limite de tentativas impede abuso.
- O hash guarda os parâmetros: aumentar o custo no futuro não invalida senhas antigas.
- Teste de unidade confere o algoritmo e os parâmetros.
