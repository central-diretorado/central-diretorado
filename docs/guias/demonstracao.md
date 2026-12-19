# Ambiente de demonstração

Um ambiente **temporário** para o diretor ver o sistema pela web. **Não é produção:** só recebe dados fictícios e é
apagado depois da apresentação. A decisão e as alternativas estão na [ADR 0033](../adr/0033-ambiente-de-demonstracao.md);
o tratamento de dados, na [LGPD](../seguranca/lgpd.md#ambiente-de-demonstração).

- **Endereço:** `https://central-demo.palaciosystems.com.br` (configurável na subida).
- **Quem entra:** só o responsável pelo projeto e o diretor, com PIN por e-mail (Cloudflare Access), e depois com a
  conta do sistema.
- **Data de remoção:** \_\_/\_\_/\_\_\_\_ (preencha ao subir; registre a remoção feita no fim deste guia).

## Como funciona

```text
navegador ──HTTPS──> Cloudflare (Access: PIN por e-mail) ──túnel cifrado──> cloudflared ──> Caddy ──> web / gateway
                                                                                │            (rede de borda)
                                          seu computador (Docker Desktop): nenhuma porta aberta no roteador
                                       gateway ──> identidade, equipe, execução, desenvolvimento, PostgreSQL, RabbitMQ
                                                                         (rede interna, sem acesso de fora)
```

- O `cloudflared` abre uma conexão **de saída** para a Cloudflare; nada entra por porta do computador nem do
  roteador, e o compose da demonstração não publica nenhuma porta. O `gerar-segredos.spec.mjs` falha se um serviço
  que publica porta no `docker-compose.yml` não a zerar no `compose.demo.yml` (`ports: !reset []`).
- O HTTPS termina na Cloudflare. O túnel entrega ao Caddy, que separa `/api` (gateway) do resto (web), como em
  produção.
- Os segredos (senhas de todo papel do banco com login, de todo usuário do RabbitMQ, do registro imutável (MinIO) e
  chaves da identidade e do gateway) são gerados no seu computador na hora da subida, fora do git, e não saem dele.
  Papel ou usuário novo entra no `infra/demo/gerar-segredos.mjs`: o `gerar-segredos.spec.mjs` compara as listas com
  o SQL de init, o `definicoes.json`, as URLs e as senhas de exemplo (`-dev`) do `docker-compose.yml`, e falha se
  alguma ficaria com a senha pública. Um `.env.demo` antigo ganha na próxima subida as senhas do registro imutável e
  as de usuário novo do RabbitMQ (`gerar-segredos.mjs --mensageria`, que regrava as definições do RabbitMQ e o
  reinicia); as senhas que já existem ficam.
- Os dados são inventados pelo seed: consultoras, potenciais, clientes, vendas, tarefas e metas de uma "Unidade
  Fictícia da Demonstração". Todas as telas mostram o aviso "Ambiente de demonstração: use só dados fictícios.".
- **Não digite dado real**, nem para testar. O único dado pessoal são os e-mails das duas contas de acesso.

## Onde roda

No seu computador, sem servidor e sem custo: a stack roda no Docker Desktop, e um Cloudflare Tunnel, com o Access na
frente, publica o endereço. O túnel sai do computador para a Cloudflare: nenhuma porta do roteador é aberta.

- **Limite:** o endereço só responde com o computador ligado, sem suspensão, com o Docker Desktop aberto e com
  internet. Depois de reiniciar, abra o Docker Desktop: a stack volta sozinha (`restart: unless-stopped`).
- **Dados:** ficam no seu computador; os e-mails das contas também ficam na Cloudflare Access.

## O que você precisa antes

- Conta na Cloudflare (o plano gratuito do Zero Trust basta), onde o DNS de `palaciosystems.com.br` já está.
- Docker Desktop, Node e o Git Bash.
- O e-mail do diretor.

## 1. Cloudflare Access: quem pode entrar (antes do túnel)

Configure o Access **antes** de publicar o endereço no túnel: assim o sistema nunca fica aberto sem a proteção.

1. Painel da Cloudflare > **Zero Trust**. Na primeira vez, escolha um nome para a equipe e o plano gratuito.
2. **Settings > Authentication > Login methods:** confirme que **One-time PIN** está disponível.
3. **Access > Applications > Add an application > Self-hosted:**
   - nome: `Central (demonstração)`;
   - **Session Duration: 24 hours**;
   - domínio: `central-demo` em `palaciosystems.com.br`;
   - em **Identity providers**, deixe só **One-time PIN**;
   - política: **Allow**, nome `Responsável e diretor`, regra **Include > Emails** com os dois e-mails.
4. Salve. A partir daqui, quem abrir o endereço recebe um PIN no e-mail, e só os dois e-mails da política conseguem.

**Scripts injetados pela Cloudflare:** a CSP do sistema bloqueia script que não veio dele. Se o **Rocket Loader** ou a
**Email Address Obfuscation** estiverem ligados na zona, desligue-os para o subdomínio da demonstração (**Rules >
Configuration Rules**, regra para o hostname, com os dois desligados). Sem isso, telas podem quebrar.

## 2. Cloudflare Tunnel: o túnel e o token

1. **Zero Trust > Networks > Tunnels > Create a tunnel > Cloudflared**, nome `central-demo`.
2. Na tela de instalação, escolha **Docker** e copie só o **token** (o texto longo depois de `--token`). Não rode o
   comando mostrado: o `subir-local.sh` sobe o cloudflared. Guarde o token só até a subida; ele dá acesso ao túnel.
3. **Antes deste passo, confira em Access > Applications que a aplicação `Central (demonstração)` da seção 1 existe.**
   Sem ela, o endereço fica público assim que o hostname é salvo. Depois, **Public Hostname > Add a public hostname:**
   - subdomínio `central-demo`, domínio `palaciosystems.com.br`;
   - **Service:** tipo `HTTP`, URL `proxy:8080`.

   A Cloudflare cria sozinha o registro DNS do subdomínio, apontando para o túnel.

Túnel criado pela linha de comando (`cloudflared tunnel create central-demo`, depois
`cloudflared tunnel route dns central-demo central-demo.palaciosystems.com.br` e `cloudflared tunnel token
central-demo` para o token) também serve: ele não tem configuração no painel, e o destino `proxy:8080` vem do
`TUNNEL_URL` do `compose.demo.yml`. O Access da seção 1 continua obrigatório antes do `route dns`.

## 3. Subir

1. Se a stack de desenvolvimento estiver no perfil `completo`, derrube-a: as duas usam a mesma sub-rede de borda.
2. No Git Bash, na raiz do repositório: `bash infra/demo/subir-local.sh`. Ele pergunta o subdomínio, o token do túnel
   (não aparece na tela), o seu e-mail e nome, e o e-mail e o nome do diretor. Depois gera segredos novos (fora do
   git), constrói as imagens uma por vez, sobe tudo, carrega os dados fictícios e mostra **o seu link secreto** para definir a
   senha, para você testar logo.

Rodar o `subir-local.sh` de novo é seguro: mantém os segredos e os dados e não pergunta outra vez.

O link é de **uso único e vale 1 hora**. Por isso o `subir-local.sh` **não** gera o do diretor: gerado na subida,
venceria antes do uso. Gere-o **na hora em que ele for entrar** e mande por um canal privado (nunca em grupo):

```bash
bash infra/demo/link.sh <e-mail do diretor>
```

O mesmo comando gera um link novo para qualquer conta (link vencido ou senha esquecida; a demonstração não envia
e-mail).

## 4. Conferir

- Abra `https://central-demo.palaciosystems.com.br`: a Cloudflare pede o e-mail e o PIN. Depois, entre com a conta
  do sistema. O aviso amarelo de demonstração aparece no topo de todas as telas.
- Teste com um e-mail fora da política: a Cloudflare não deixa passar.
- Nenhum container da demonstração publica porta: na coluna `PORTS` do comando abaixo não aparece `0.0.0.0` nem
  `127.0.0.1`.

  ```bash
  docker compose -f docker-compose.yml -f infra/demo/compose.demo.yml --env-file infra/demo/.env.demo --profile completo --profile tunel ps
  ```

## Manutenção dos dados pessoais

A rotina de retenção e de pedidos de titulares (ADR 0029 e 0032) não fica agendada, porque o computador não fica
ligado. Rode-a à mão, na raiz do repositório, depois de testar um pedido de eliminação:

```bash
for s in identidade equipe execucao desenvolvimento; do
  docker compose -f docker-compose.yml -f infra/demo/compose.demo.yml --env-file infra/demo/.env.demo run --rm --no-deps manutencao-$s
done
```

## Remoção

Na data combinada:

1. `bash infra/demo/remover-local.sh` (pede para digitar `REMOVER`). Apaga a stack, os dados e os segredos da
   demonstração, sem tocar no repositório nem nas imagens que a stack de desenvolvimento também usa. Funciona também
   sem o `infra/demo/.env.demo` (apagado à mão ou por um `git clean`): apaga pelo projeto `central-demo` do compose e
   só diz que terminou quando não sobra volume da demonstração no disco.
2. A sua parte:
   - [ ] **Cloudflare Zero Trust:** apagar o túnel `central-demo` (Networks > Tunnels) e a aplicação
         `Central (demonstração)` (Access > Applications).
   - [ ] **Cloudflare DNS:** apagar o registro `central-demo`, se ficou algum.
   - [ ] Registrar aqui a data em que a remoção foi feita: \_\_/\_\_/\_\_\_\_.

Com os dados apagados do computador e a aplicação do Access apagada, os e-mails das duas contas saem dos dois lugares
onde estavam.

## Problemas comuns

| Sintoma                                     | Causa provável e o que fazer                                                                                                                                                                                                                                              |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Erro 1033 ou "túnel indisponível"           | O cloudflared não está rodando ou o token está errado: `docker compose ... logs cloudflared` (comando completo acima).                                                                                                                                                    |
| Erro 502 da Cloudflare                      | O hostname público aponta para outro destino: confira `HTTP` e `proxy:8080` no túnel.                                                                                                                                                                                     |
| Tela quebrada, erros de CSP no navegador    | Rocket Loader ou ofuscação de e-mail ligados para o subdomínio (seção 1).                                                                                                                                                                                                 |
| "Link inválido ou vencido" ao definir senha | O link vale 1 hora e uma vez só: gere outro com o `link.sh`.                                                                                                                                                                                                              |
| Serviço "não ficou saudável"                | Veja o log do serviço (`... logs <serviço>`). Rodar o `subir-local.sh` de novo é seguro: ele mantém segredos e dados.                                                                                                                                                     |
| O build fica parado no `npm ci`, sem CPU    | Os containers do build sem rede (acontece atrás de VPN). Teste com `docker run --rm alpine wget -qO- https://registry.npmjs.org`. Se o DNS falha, ponha `"dns": ["1.1.1.1"]` em **Docker Desktop > Settings > Docker Engine**, aplique e rode o `subir-local.sh` de novo. |
| `npm error network` ou `ETIMEDOUT` no build | Queda de conexão com o registro do npm. O `subir-local.sh` constrói uma imagem por vez e tenta cada uma até 3 vezes; o que já baixou fica no cache. Se ainda falhar, confira a rede e rode de novo.                                                                       |
