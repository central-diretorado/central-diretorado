# 0033 — Ambiente de demonstração temporário: Droplet, túnel da Cloudflare e Access

- Situação: Aceita
- Data: 2026-12-12

## Contexto

O diretor precisa ver o sistema pela web antes da produção existir. Não há dados reais autorizados para isso, nem
provedor de e-mail. O ambiente é temporário: existe para a apresentação e é apagado depois, numa data combinada.

O responsável pelo projeto decidiu, em 12/12/2026:

- um Droplet da DigitalOcean (Ubuntu 24.04) rodando o `docker compose` do projeto, no perfil `completo`;
- publicação por um túnel da Cloudflare num subdomínio de um domínio que já está na Cloudflare, sem nenhuma porta
  aberta no servidor além do SSH com chave;
- acesso protegido pela Cloudflare Access, com PIN por e-mail, só para o e-mail do diretor e o do responsável;
- só dados fictícios, com um aviso fixo em todas as telas e `noindex`;
- segredos novos, gerados na subida e fora do git;
- o código do seed fora das imagens de produção.

## Decisão

1. **Override do compose** (`infra/demo/compose.demo.yml`) sobre o `docker-compose.yml`, em vez de um compose
   próprio. A topologia de redes (borda e interna) é a mesma da referência de produção. O override tira todas as
   portas publicadas (`ports: !reset []`): porta publicada pelo Docker passaria por cima do firewall do host.
2. **O túnel aponta para o Caddy**, sem HTTPS automático, e não direto para a web. A web de produção não encaminha
   `/api` (o encaminhamento do `next.config.ts` é só de desenvolvimento). O Caddy mantém, num domínio só, o
   roteamento `/api` → gateway e o resto → web ([ADR 0010](0010-web-nextjs-mesmo-dominio.md)), o limite de 1 MB no
   corpo e o IP real do cliente. O HTTPS termina na Cloudflare; do cloudflared ao Caddy, o tráfego fica na rede de
   borda.
3. **IP do cliente:** o Caddy confia nos cabeçalhos de IP e de protocolo **só** quando a requisição vem do IP fixo do
   cloudflared (`trusted_proxies`). Sem isso, todas as pessoas teriam o IP do túnel, e o limite de tentativas de
   login do gateway seria um só para todo mundo.
4. **Segredos:** `infra/demo/gerar-segredos.mjs` gera, no servidor, as senhas de cada papel do banco, dos usuários
   do RabbitMQ e os segredos da identidade e do gateway. As senhas públicas do desenvolvimento não são reaproveitadas:
   o SQL de papéis recebe um segundo arquivo que troca cada senha, e o `definicoes.json` é regravado com hashes novos.
5. **Seed fora da produção:** cada serviço com dados tem `demo/semear-demo.ts`, que entra no typecheck e no lint, mas
   não no `dist`. O `servicos/Dockerfile` ganhou o alvo `demo`, que compila o seed em `dist-demo`. O `producao`
   continua sendo o último estágio, ou seja, o padrão do `docker build` sem `--target` (CI e compose). Os seeds
   também recusam rodar sem `AMBIENTE=demo`.
6. **Seed pelos serviços de domínio**, não por SQL: passa pelas validações, pelo RLS, pelo histórico e pela outbox,
   como no uso normal. É idempotente (procura pelo nome antes de criar).
7. **Contas sem senha conhecida:** como no `criar-unidade` ([primeiro acesso](../guias/primeiro-acesso.md)), cada
   conta nasce com uma senha aleatória e recebe um link de uso único para definir a própria senha.
8. **Aviso de demonstração** lido em tempo de execução (`AMBIENTE=demo`): a mesma imagem da web serve à produção e à
   demonstração.

## Alternativas consideradas

- **Túnel direto para a web**, com regras de caminho no túnel (`/api` → gateway): tiraria o limite de corpo e a troca
  do IP do cliente, e a configuração ficaria só no painel da Cloudflare, fora do repositório.
- **Portas 80/443 abertas, com o HTTPS do Caddy:** expõe o servidor à internet inteira e exige outra camada para
  restringir quem entra. O Access na frente do túnel resolve isso sem porta aberta.
- **Seed por SQL direto no banco:** mais rápido de escrever, mas pularia as regras de domínio e os eventos, e
  quebraria a cada mudança de esquema sem o compilador avisar.
- **Seed na imagem de produção, só com a trava de `AMBIENTE`:** recusado pelo responsável. O código que só serve à
  demonstração não deve ir para produção.
- **Railway ou Vercel:** não rodam o `docker compose`. Na Railway, cada peça vira um serviço e a subida precisaria ser
  refeita; na Vercel só cabe a web, e o gateway teria de ficar exposto na internet. Ambas custam.

## Opção gratuita (adendo)

O responsável preferiu não pagar servidor. A mesma stack sobe **no computador dele** (`infra/demo/subir-local.sh`),
com o mesmo túnel e o mesmo Access: nada do desenho de segurança muda, só onde os containers rodam. O custo é zero e
os dados ficam no Brasil; o preço é que o endereço só responde com o computador ligado e o Docker Desktop aberto. O
caminho do Droplet continua documentado para quando o ambiente precisar ficar no ar sem depender dele.

## Só a opção local (atualização de 17/12/2026)

O responsável deixou de usar a DigitalOcean. O caminho do Droplet saiu do repositório (`infra/demo/subir.sh`,
`infra/demo/remover.sh` e as seções do guia): a demonstração roda só no computador do responsável, pelo
`subir-local.sh`. O desenho de segurança não muda (túnel de saída, Access na frente, nenhuma porta publicada, segredos
novos). Sem servidor ligado o tempo todo, a manutenção dos dados pessoais roda à mão (guia). Se um dia a demonstração
precisar ficar no ar sem o computador, o caminho de servidor volta numa nova atualização desta ADR, no provedor que
for escolhido.

## Volta do Droplet (atualização de 21/12/2026)

O responsável decidiu que a demonstração de verdade fica num Droplet da DigitalOcean (2 vCPU / 4 GB, Ubuntu 24.04),
para o endereço responder sem depender do computador dele; o computador fica para testar a subida. Voltam o
`infra/demo/subir.sh` e o `infra/demo/remover.sh`, com três mudanças em relação à versão de 12/12:

- **Um só caminho de subida.** O `subir.sh` só prepara o servidor (SSH só por chave, UFW só com SSH, atualizações
  automáticas, swap, Docker com a chave conferida) e chama o `subir-local.sh`, que já tem as correções feitas desde
  então (token na segunda subida, senhas do registro imutável, build uma imagem por vez com novas tentativas). Sem
  Node no servidor, o `subir-local.sh` roda o `gerar-segredos.mjs` no `node:26-alpine` fixado no `servicos/Dockerfile`.
  O `remover.sh` chama o `remover-local.sh` e apaga o que só existe no servidor.
- **Sem deploy key.** O repositório é público ([ADR 0022](0022-seguranca-da-ci.md#repositório-público-atualização-de-17122026)): o clone é por HTTPS, só leitura,
  e não há chave de acesso ao GitHub no servidor para cadastrar nem para apagar.
- **Um túnel por máquina.** O token do túnel usado no computador ficou gravado no `.env.demo` de lá; o Droplet ganha um
  túnel novo e o antigo é apagado na Cloudflare, o que invalida o token antigo.

A manutenção dos dados pessoais volta a rodar a cada 15 minutos (cron), agora também a da identidade. Os e-mails das
duas contas voltam a ficar fora do Brasil enquanto o Droplet existir ([LGPD](../seguranca/lgpd.md#ambiente-de-demonstração)).

## Consequências

- No Droplet, o ambiente sobe com o `infra/demo/subir.sh` e é apagado com o `infra/demo/remover.sh`; no computador,
  com o `infra/demo/subir-local.sh` e o `infra/demo/remover-local.sh`. Painel, conta e cobrança ficam com o
  responsável, num checklist ([guia](../guias/demonstracao.md)).
- Os e-mails das duas contas de acesso são os únicos dados pessoais da demonstração. Ficam na máquina da demonstração
  e na Cloudflare Access e saem com a remoção ([LGPD](../seguranca/lgpd.md#ambiente-de-demonstração)).
- A demonstração não envia e-mail. Um link vencido é refeito com o `infra/demo/link.sh`.
- Os seeds dependem das assinaturas dos serviços de domínio: uma mudança nelas quebra o typecheck do seed, e o
  conserto vem no mesmo PR.
