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
                                  Droplet: nenhuma porta aberta além do SSH com chave (no computador: nenhuma)
                                       gateway ──> identidade, equipe, execução, desenvolvimento, PostgreSQL, RabbitMQ
                                                                         (rede interna, sem acesso de fora)
```

- O `cloudflared` abre uma conexão **de saída** para a Cloudflare; nada entra por porta da máquina. No Droplet, o
  firewall só deixa entrar SSH; o compose da demonstração não publica nenhuma porta. O `gerar-segredos.spec.mjs` falha
  se um serviço que publica porta no `docker-compose.yml` não a zerar no `compose.demo.yml` (`ports: !reset []`).
- O HTTPS termina na Cloudflare. O túnel entrega ao Caddy, que separa `/api` (gateway) do resto (web), como em
  produção.
- Os segredos (senhas de todo papel do banco com login, de todo usuário do RabbitMQ, do registro imutável (MinIO) e
  chaves da identidade e do gateway) são gerados na máquina da demonstração na hora da subida, fora do git, e não
  saem dela. Papel ou usuário novo entra no `infra/demo/gerar-segredos.mjs`: o `gerar-segredos.spec.mjs` compara as
  listas com o SQL de init, o `definicoes.json`, as URLs e as senhas de exemplo (`-dev`) do `docker-compose.yml`, e
  falha se alguma ficaria com a senha pública. Um `.env.demo` antigo ganha na próxima subida as senhas do registro
  imutável e as de usuário novo do RabbitMQ (`gerar-segredos.mjs --mensageria`, que regrava as definições do RabbitMQ
  e o reinicia); as senhas que já existem ficam.
- Os dados são inventados pelo seed: consultoras, potenciais, clientes, vendas, tarefas e metas de uma "Unidade
  Fictícia da Demonstração". Todas as telas mostram o aviso "Ambiente de demonstração: use só dados fictícios.".
- **Não digite dado real**, nem para testar. O único dado pessoal são os e-mails das duas contas de acesso.

## Onde roda

- **Droplet da DigitalOcean (a demonstração de verdade):** fica no ar sem depender do seu computador. Custa o Droplet
  enquanto ele existir. Os e-mails das contas ficam no Droplet, fora do Brasil (a DigitalOcean não tem região aqui), e
  na Cloudflare Access.
- **Seu computador (para testar):** sem custo, no Docker Desktop. O endereço só responde com o computador ligado, sem
  suspensão, com o Docker Desktop aberto e com internet. Depois de reiniciar, abra o Docker Desktop: a stack volta
  sozinha (`restart: unless-stopped`).

As duas usam o mesmo script de subida (`infra/demo/subir-local.sh`; no Droplet, o `subir.sh` prepara o servidor e o
chama). **Um túnel para cada máquina:** ao mudar a demonstração de lugar, apague o túnel antigo na Cloudflare e crie
outro (seção 3). O token do antigo ficou gravado na outra máquina, e apagar o túnel o invalida.

## O que você precisa antes

- Conta na Cloudflare (o plano gratuito do Zero Trust basta), onde o DNS de `palaciosystems.com.br` já está.
- O e-mail do diretor.
- **No Droplet:** conta na DigitalOcean (com cartão) e uma chave SSH no seu computador. No PowerShell:
  `ssh-keygen -t ed25519` (aceite o caminho padrão e ponha uma frase-senha). A pública fica em
  `~/.ssh/id_ed25519.pub`.
- **No seu computador:** Docker Desktop, Node e o Git Bash.

## 1. DigitalOcean: conta, alerta de cobrança e Droplet

Só para o Droplet.

1. Crie a conta e ligue a verificação em duas etapas (**Settings > Security**).
2. **Alerta de cobrança:** **Billing > Billing alerts**, com um valor um pouco acima do preço mensal do Droplet. O
   alerta só avisa; quem para a cobrança é a destruição do Droplet (seção "Remoção").
3. Cadastre a sua chave SSH pública (**Settings > Security > SSH Keys > Add SSH Key**, colando o conteúdo do
   `id_ed25519.pub`).
4. **Create > Droplets:**
   - imagem **Ubuntu 24.04 (LTS) x64**;
   - tamanho **Basic, Regular, 2 vCPU / 4 GB** ([Tamanho do Droplet](#tamanho-do-droplet));
   - região: a mais próxima disponível (a DigitalOcean não tem região no Brasil; por isso a LGPD trata os e-mails das
     contas como dado fora do Brasil);
   - autenticação: **SSH Key** (a sua), nunca senha;
   - nome: `central-demo`. Sem backups, sem volumes extras e sem o agente de monitoramento.
5. Anote o IP público do Droplet.
6. Opcional, mais uma camada: **Networking > Firewalls**, regra de entrada só para SSH (22) a partir do seu IP,
   aplicada ao Droplet. Se o seu IP mudar, o SSH para de entrar até você atualizar a regra.

## 2. Cloudflare Access: quem pode entrar (antes do túnel)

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

## 3. Cloudflare Tunnel: o túnel e o token

1. **Zero Trust > Networks > Tunnels > Create a tunnel > Cloudflared**, nome `central-demo`.
2. Na tela de instalação, escolha **Docker** e copie só o **token** (o texto longo depois de `--token`). Não rode o
   comando mostrado: o script de subida sobe o cloudflared. Guarde o token só até a subida; ele dá acesso ao túnel.
3. **Antes deste passo, confira em Access > Applications que a aplicação `Central (demonstração)` da seção 2 existe.**
   Sem ela, o endereço fica público assim que o hostname é salvo. Depois, **Public Hostname > Add a public hostname:**
   - subdomínio `central-demo`, domínio `palaciosystems.com.br`;
   - **Service:** tipo `HTTP`, URL `proxy:8080`.

   A Cloudflare cria sozinha o registro DNS do subdomínio, apontando para o túnel.

Túnel criado pela linha de comando (`cloudflared tunnel create central-demo`, depois
`cloudflared tunnel route dns central-demo central-demo.palaciosystems.com.br` e `cloudflared tunnel token
central-demo` para o token) também serve: ele não tem configuração no painel, e o destino `proxy:8080` vem do
`TUNNEL_URL` do `compose.demo.yml`. O Access da seção 2 continua obrigatório antes do `route dns`.

Já existe um túnel `central-demo` de outra máquina? Apague-o (**Networks > Tunnels >** o túnel **> Delete**) antes
de criar o novo. O registro DNS do subdomínio sai junto ou é recriado pelo túnel novo; confira em **DNS > Records**.

## 4. Subir

### No Droplet

No PowerShell (ou no Git Bash), na raiz do repositório, com a `main` em dia:

```bash
scp infra/demo/subir.sh root@<ip-do-droplet>:
ssh -t root@<ip-do-droplet> bash subir.sh
```

Na primeira conexão, o SSH mostra a impressão digital do servidor e pergunta se confia: responda `yes`. O `-t` dá um
terminal à sessão: sem ele, o script recusa, porque o token apareceria na tela. O script:

1. trava o SSH só com chave (`PasswordAuthentication no`, `PermitRootLogin prohibit-password`), liga o firewall só com
   SSH, as atualizações automáticas de segurança e um swap de 4 GB;
2. instala o Docker pelo repositório oficial, conferindo a chave pela impressão digital;
3. clona o repositório (público, por HTTPS) em `/opt/central-demo`;
4. pergunta o subdomínio, o **token do túnel (não aparece na tela)**, o seu e-mail e nome e o e-mail e o nome do
   diretor. Digite você mesmo: não cole o token em nenhum outro lugar;
5. gera segredos novos, só no servidor; constrói as imagens uma por vez (de 10 a 20 minutos com 2 vCPU); sobe tudo;
   carrega os dados fictícios e mostra **o seu link secreto** para definir a senha, para você testar logo;
6. agenda a manutenção dos dados pessoais (retenção e pedidos de titulares, ADR 0029 e 0032) a cada 15 minutos, em
   `/etc/cron.d/central-demo-manutencao`. A saída vai para o syslog (`journalctl -t central-demo`), e o `remover.sh`
   apaga o agendamento.

Rodar de novo (`ssh -t root@<ip> bash subir.sh`) é seguro: atualiza o código para a `main`, mantém os segredos e os
dados e não pergunta outra vez.

### No seu computador

1. Se a stack de desenvolvimento estiver no perfil `completo`, derrube-a: as duas usam a mesma sub-rede de borda.
2. No Git Bash, na raiz do repositório: `bash infra/demo/subir-local.sh`. Ele faz o mesmo que os passos 4 e 5 acima.
   Para testar sem a Cloudflare: `SEM_TUNEL=1 bash infra/demo/subir-local.sh`, com contas fictícias no domínio
   reservado `exemplo.invalid`.

### O link do diretor

O link é de **uso único e vale 1 hora**. Por isso a subida **não** gera o do diretor: gerado na subida, venceria antes
do uso. Gere-o **na hora em que ele for entrar** e mande por um canal privado (nunca em grupo):

```bash
ssh root@<ip-do-droplet> bash /opt/central-demo/infra/demo/link.sh <e-mail do diretor>   # Droplet
bash infra/demo/link.sh <e-mail do diretor>                                              # seu computador
```

O mesmo comando gera um link novo para qualquer conta (link vencido ou senha esquecida; a demonstração não envia
e-mail).

## 5. Conferir

- Abra `https://central-demo.palaciosystems.com.br`: a Cloudflare pede o e-mail e o PIN. Depois, entre com a conta
  do sistema. O aviso amarelo de demonstração aparece no topo de todas as telas.
- Teste com um e-mail fora da política: a Cloudflare não deixa passar.
- No Droplet, nada além do SSH escutando para fora. Só a porta 22 deve aparecer:

  ```bash
  ssh root@<ip-do-droplet> "ss -tlnp | grep -v '127.0.0' ; ufw status"
  ```

- Nenhum container da demonstração publica porta: na coluna `PORTS` do comando abaixo (no Droplet, dentro de
  `/opt/central-demo`) não aparece `0.0.0.0` nem `127.0.0.1`.

  ```bash
  docker compose -f docker-compose.yml -f infra/demo/compose.demo.yml --env-file infra/demo/.env.demo --profile completo --profile tunel ps
  ```

## Tamanho do Droplet

**Basic, Regular, 2 vCPU / 4 GB.** A stack no ar, com o seed, usa cerca de 1 GB (medido em dezembro de 2026). O pico
é o build: com as seis imagens em paralelo passou de 4 GB; hoje o script constrói uma por vez, e o swap de 4 GB
absorve o que passar da RAM. 1 ou 2 GB rodam a stack, mas não o build. 4 vCPU / 8 GB só deixa a subida mais rápida,
pelo dobro do preço.

## Manutenção dos dados pessoais

No Droplet, ela roda sozinha a cada 15 minutos (seção 4). No seu computador não fica agendada, porque ele não fica
ligado: rode-a à mão, na raiz do repositório, depois de testar um pedido de eliminação:

```bash
for s in identidade equipe execucao desenvolvimento; do
  docker compose -f docker-compose.yml -f infra/demo/compose.demo.yml --env-file infra/demo/.env.demo run --rm --no-deps manutencao-$s
done
```

## Remoção

Na data combinada:

1. **Droplet:** `ssh -t root@<ip-do-droplet> bash /opt/central-demo/infra/demo/remover.sh` (pede para digitar
   `REMOVER`). Apaga o agendamento da manutenção, a stack com os volumes (bancos e fila), os segredos, todas as
   imagens e o código. Ele só roda na cópia do servidor (`/opt/central-demo`): num clone de desenvolvimento, recusa,
   para não apagar o repositório.

   **Seu computador:** `bash infra/demo/remover-local.sh` (pede para digitar `REMOVER`). Apaga a stack, os dados e os
   segredos da demonstração, sem tocar no repositório nem nas imagens que a stack de desenvolvimento também usa
   (PostgreSQL, RabbitMQ, Caddy, MinIO). Funciona também sem o `infra/demo/.env.demo` (apagado à mão ou por um
   `git clean`) e com um `.env.demo` de versão antiga, que o compose recusa por faltar senha nova: apaga pelo projeto
   `central-demo` do compose e só diz que terminou quando não sobra volume da demonstração no disco.

2. A sua parte:
   - [ ] **DigitalOcean:** destruir o Droplet (**Destroy**) e conferir que não sobrou volume nem snapshot. É isso que
         para a cobrança.
   - [ ] **Cloudflare Zero Trust:** apagar o túnel `central-demo` (Networks > Tunnels) e a aplicação
         `Central (demonstração)` (Access > Applications).
   - [ ] **Cloudflare DNS:** apagar o registro `central-demo`, se ficou algum.
   - [ ] Registrar aqui a data em que a remoção foi feita: \_\_/\_\_/\_\_\_\_.

Com a máquina limpa (o Droplet destruído) e a aplicação do Access apagada, os e-mails das duas contas saem dos dois
lugares onde estavam.

## Problemas comuns

| Sintoma                                     | Causa provável e o que fazer                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Erro 1033 ou "túnel indisponível"           | O cloudflared não está rodando ou o token está errado: `docker compose ... logs cloudflared` (comando completo na seção 5).                                                                                                                                                                                                               |
| Erro 502 da Cloudflare                      | O hostname público aponta para outro destino: confira `HTTP` e `proxy:8080` no túnel.                                                                                                                                                                                                                                                     |
| Tela quebrada, erros de CSP no navegador    | Rocket Loader ou ofuscação de e-mail ligados para o subdomínio (seção 2).                                                                                                                                                                                                                                                                 |
| "Link inválido ou vencido" ao definir senha | O link vale 1 hora e uma vez só: gere outro com o `link.sh`.                                                                                                                                                                                                                                                                              |
| `Permission denied (publickey)` no SSH      | O Droplet foi criado sem a sua chave, ou o SSH está oferecendo outra. Confira a chave em Settings > Security e use `ssh -i ~/.ssh/id_ed25519 ...`.                                                                                                                                                                                        |
| Serviço "não ficou saudável"                | Veja o log do serviço (`... logs <serviço>`). Rodar a subida de novo é seguro: ela mantém segredos e dados.                                                                                                                                                                                                                               |
| O build fica parado no `npm ci`, sem CPU    | Os containers do build sem rede (acontece atrás de VPN, não no Droplet). Teste com `docker run --rm alpine wget -qO- https://registry.npmjs.org`. Se o DNS falha, ponha `"dns": ["1.1.1.1"]` em **Docker Desktop > Settings > Docker Engine** (no Linux, `/etc/docker/daemon.json` e `systemctl restart docker`) e rode a subida de novo. |
| `npm error network` ou `ETIMEDOUT` no build | Queda de conexão com o registro do npm. A subida constrói uma imagem por vez e tenta cada uma até 3 vezes; o que já baixou fica no cache. Se ainda falhar, confira a rede e rode de novo.                                                                                                                                                 |
