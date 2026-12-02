# 0008 — Papéis e permissões por unidade

- Situação: Aceita
- Data: 2026-12-01

## Contexto

O PDF prevê o "Administrador" e "acesso individual limitado se houver login de consultora". Um usuário pode
pertencer a mais de uma unidade, com papéis diferentes.

## Decisão

- Papéis por unidade (membro do Better Auth): `diretora` (dona; criada com a unidade), `administrador`
  (gestão delegada) e `consultora` (acesso individual; por enquanto não vê dados da equipe).
- Permissões como **recurso → ações** no mapa único `packages/contratos/src/permissoes.ts`, usado:
  - pelo Better Auth (convites, membros, unidade);
  - pelos serviços (`@ExigePermissao({ consultora: ['editar'] })`, verificado com o papel do token de contexto);
  - pela web/app só para esconder botões (a decisão é sempre do servidor).
- **Toda rota declara a regra**: `@ExigePermissao` ou `@Publico`. Rota sem nenhum dos dois é **negada** e um
  teste automatizado em cada serviço percorre as rotas para garantir.
- A consultora não lista membros/convites da unidade (hook no Better Auth): evitaria expor nome e e-mail das
  colegas (LGPD).
- Administrador não pode convidar/promover alguém a diretora (regra do Better Auth, testada).

## Consequências

- Novo módulo = novo recurso no mapa + concessão aos papéis + `@ExigePermissao` nas rotas.
- O vínculo com a unidade é relido a cada troca de token: remover alguém tira o acesso na hora.
- Os nomes e o escopo exatos dos papéis precisam de confirmação do negócio (pendências).
