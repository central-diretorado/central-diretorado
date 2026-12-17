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
                                                         Droplet: nenhuma porta aberta além do SSH com chave
                                       gateway ──> identidade, equipe, execução, desenvolvimento, PostgreSQL, RabbitMQ
                                                                         (rede interna, sem acesso de fora)
```

- O `cloudflared` abre uma conexão **de saída** para a Cloudflare; nada entra por porta do servidor. O firewall só
  deixa entrar SSH, e o compose da demonstração não publica nenhuma porta.
- O HTTPS termina na Cloudflare. O túnel entrega ao Caddy, que separa `/api` (gateway) do resto (web), como em
  produção.
- Os segredos (senhas de todo papel do banco com login, de todo usuário do RabbitMQ e chaves da identidade e do
  gateway) são gerados no servidor na hora da subida e não saem dele. Papel ou usuário novo entra no
  `infra/demo/gerar-segredos.mjs`: o `gerar-segredos.spec.mjs` compara as listas com o SQL de init, o
  `definicoes.json` e as URLs do `docker-compose.yml`, e falha se alguma ficaria com a senha pública.
- Os dados são inventados pelo seed: consultoras, potenciais, clientes, vendas, tarefas e metas de uma "Unidade
  Fictícia da Demonstração". Todas as telas mostram o aviso "Ambiente de demonstração: use só dados fictícios.".
- **Não digite dado real**, nem para testar. O único dado pessoal são os e-mails das duas contas de acesso.

## O que você precisa antes

- Conta na DigitalOcean (com cartão) e na Cloudflare, onde o DNS de `palaciosystems.com.br` já está. Sem
  DigitalOcean, veja a [opção gratuita](#opção-gratuita-no-seu-computador).
- Acesso de administrador ao repositório no GitHub (para cadastrar a deploy key).
- Uma chave SSH no seu computador (`ssh-keygen -t ed25519`, se ainda não tiver).
- O e-mail do diretor.

## Opção gratuita: no seu computador

Sem servidor e sem custo: a stack roda no Docker Desktop do seu computador, e o mesmo Cloudflare Tunnel, com o Access
na frente, publica o endereço. O túnel sai do computador para a Cloudflare: nenhuma porta do roteador é aberta.

- **Limite:** o endereço só responde com o computador ligado, sem suspensão, com o Docker Desktop aberto e com
  internet. Depois de reiniciar, abra o Docker Desktop: a stack volta sozinha (`restart: unless-stopped`).
- **Precisa:** conta na Cloudflare (o plano gratuito do Zero Trust basta), Docker Desktop, Node e o Git Bash. Não
  precisa da DigitalOcean, de chave SSH nem de deploy key.
- **Dados:** ficam no seu computador; os e-mails das contas também ficam na Cloudflare Access.

Passos:

1. Faça as seções [2 (Access)](#2-cloudflare-access-quem-pode-entrar-antes-do-túnel) e
   [3 (túnel)](#3-cloudflare-tunnel-o-túnel-e-o-token), nessa ordem. Pule a 1.
2. Se a stack de desenvolvimento estiver no perfil `completo`, derrube-a: as duas usam a mesma sub-rede de borda.
3. No Git Bash, na raiz do repositório: `bash infra/demo/subir-local.sh`. Ele pergunta o subdomínio, o token
   (não aparece na tela) e as duas contas, gera segredos novos (fora do git), sobe tudo e mostra o **seu** link.
4. Na hora em que o diretor for entrar: `bash infra/demo/link.sh <e-mail do diretor>`, e mande o link por canal
   privado (vale 1 hora, uso único).
5. Na data combinada: `bash infra/demo/remover-local.sh` (apaga a stack, os dados e os segredos da demonstração, sem
   tocar no repositório nem nas imagens da stack de desenvolvimento) e a parte da Cloudflare da seção "Remoção".

Rodar o `subir-local.sh` de novo é seguro: mantém os segredos e os dados e não pergunta outra vez.

Na opção local não há agendamento da manutenção (o computador não fica ligado). Para rodá-la, na raiz do repositório:
`docker compose -f docker-compose.yml -f infra/demo/compose.demo.yml --env-file infra/demo/.env.demo run --rm --no-deps manutencao-equipe`
(e o mesmo com `manutencao-execucao` e `manutencao-desenvolvimento`).

## 1. DigitalOcean: conta, alerta de cobrança e Droplet

1. Crie a conta e ligue a verificação em duas etapas (**Settings > Security**).
2. **Alerta de cobrança:** **Settings > Billing > Billing alerts**, com um valor um pouco acima do preço mensal do
   Droplet escolhido. O alerta só avisa; quem para a cobrança é a destruição do Droplet (seção "Remoção").
3. Cadastre a sua chave SSH pública (**Settings > Security > SSH Keys**).
4. **Create > Droplets:**
   - imagem **Ubuntu 24.04 (LTS) x64**;
   - tamanho: veja [Tamanho do Droplet](#tamanho-do-droplet);
   - região: a mais próxima disponível (a DigitalOcean não tem região no Brasil; por isso a LGPD trata os e-mails das
     contas como dado fora do Brasil);
   - autenticação: **SSH Key** (a sua), nunca senha;
   - nome: `central-demo`. Sem backups nem volumes extras.
5. Opcional, mais uma camada: **Networking > Firewalls**, regra de entrada só para SSH (22) a partir do seu IP,
   aplicada ao Droplet.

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
   comando mostrado: o `subir.sh` sobe o cloudflared. Guarde o token só até a subida; ele dá acesso ao túnel.
3. **Antes deste passo, confira em Access > Applications que a aplicação `Central (demonstração)` da seção 2 existe.**
   Sem ela, o endereço fica público assim que o hostname é salvo. Depois, **Public Hostname > Add a public hostname:**
   - subdomínio `central-demo`, domínio `palaciosystems.com.br`;
   - **Service:** tipo `HTTP`, URL `proxy:8080`.

   A Cloudflare cria sozinha o registro DNS do subdomínio, apontando para o túnel.

## 4. Subir

No seu computador, na raiz do repositório:

```bash
scp infra/demo/subir.sh root@<ip-do-droplet>:
ssh -t root@<ip-do-droplet> bash subir.sh
```

O `-t` dá um terminal à sessão: sem ele, o token aparece na tela enquanto você digita. O script pergunta o subdomínio,
o token do túnel (não aparece na tela), o seu e-mail e nome, e o e-mail e o nome do diretor. Depois:

1. trava o SSH só com chave (`PasswordAuthentication no`, `PermitRootLogin prohibit-password`), liga o firewall só com
   SSH, as atualizações automáticas de segurança e um swap;
2. instala o Docker pelo repositório oficial;
3. **mostra uma chave pública e para.** Cadastre-a no GitHub: repositório > **Settings > Deploy keys > Add deploy
   key**, título `central-demo`, **sem** marcar "Allow write access". Volte e tecle Enter;
4. clona o repositório em `/opt/central-demo`, gera os segredos, constrói as imagens e sobe tudo;
5. carrega os dados fictícios e mostra **o seu link secreto** para definir a senha, para você testar logo;
6. agenda a manutenção dos dados pessoais (retenção e pedidos de titulares, ADR 0029 e 0032) a cada 15 minutos, em
   `/etc/cron.d/central-demo-manutencao`. A saída vai para o syslog (`journalctl -t central-demo`), e o `remover.sh`
   apaga o agendamento.

O link é de **uso único e vale 1 hora**. Por isso o `subir.sh` **não** gera o do diretor: gerado na subida, venceria
antes do uso. Gere-o **na hora em que ele for entrar** e mande por um canal privado (nunca em grupo):

```bash
ssh root@<ip-do-droplet> bash /opt/central-demo/infra/demo/link.sh <e-mail do diretor>
```

O mesmo comando gera um link novo para qualquer conta (link vencido ou senha esquecida; a demonstração não envia
e-mail).

## 5. Conferir

- Abra `https://central-demo.palaciosystems.com.br`: a Cloudflare pede o e-mail e o PIN. Depois, entre com a conta
  do sistema. O aviso amarelo de demonstração aparece no topo de todas as telas.
- Teste com um e-mail fora da política: a Cloudflare não deixa passar.
- No servidor, nada além do SSH escutando para fora:

  ```bash
  ss -tlnp | grep -v '127.0.0' ; ufw status
  ```

  Só a porta 22 deve aparecer (o Docker não publica nenhuma porta neste ambiente).

- Para ver os serviços: `cd /opt/central-demo && docker compose -f docker-compose.yml -f infra/demo/compose.demo.yml --env-file infra/demo/.env.demo --profile completo --profile tunel ps`

## Tamanho do Droplet

**Recomendação: Basic, Regular, 2 vCPU / 4 GB.** Constrói as imagens no próprio servidor, com o swap de 4 GB que o
`subir.sh` cria, e roda a stack com folga.

Medido em dezembro de 2026, num Ubuntu 24.04 limpo (WSL), com o `subir.sh` deste repositório e o seed carregado.
Memória dos processos do servidor (Docker e containers), sem o cache de disco:

| Momento                                       | Memória                                 | CPU              |
| --------------------------------------------- | --------------------------------------- | ---------------- |
| Build das 6 imagens (em paralelo)             | pico de **4,1 GB**, por 1 a 2 minutos   | todos os núcleos |
| Stack no ar, com o seed, parada               | **~1,0 GB** (containers: 0,55 a 0,8 GB) | perto de zero    |
| Stack com carga (200 páginas, 10 de cada vez) | containers: 0,6 GB                      | picos curtos     |

O build pede cerca de 4 vezes o que a stack usa rodando. Por isso:

- **2 vCPU / 4 GB (recomendado):** o pico do build passa um pouco da RAM e o swap absorve o excesso. O build fica mais
  lento que numa máquina grande (medido com 12 núcleos: 5 minutos; com 2 vCPU, estimativa de 10 a 15), mas só
  acontece na subida. Depois,
  sobram uns 3 GB.
- **4 vCPU / 8 GB:** sobra demais. A stack usa 1/8 da memória e o custo dobra. Só vale se a subida precisar ser
  rápida.
- **1 ou 2 GB:** a stack roda (1 GB), mas o build no servidor não cabe. Só com a alternativa abaixo.

### Alternativa: construir no seu computador e mandar as imagens

Para usar um Droplet menor (2 GB), construa as imagens no seu computador e mande-as prontas. O servidor não constrói
nada. O envio tem uns 840 MB comprimidos.

1. Rode o `subir.sh` com `IMAGENS_PRONTAS=1` (`ssh -t root@<ip> IMAGENS_PRONTAS=1 bash subir.sh`). Ele prepara o
   servidor (SSH, firewall, Docker, código e segredos) e para com "falta a imagem central-demo/...".
2. No seu computador, na raiz do repositório e **no mesmo commit** que o servidor clonou (a versão aparece na saída do
   `subir.sh`):

   ```bash
   for s in identidade equipe execucao desenvolvimento; do
     docker build -f servicos/Dockerfile --target demo --build-arg SERVICO=$s -t central-demo/$s:demo .
   done
   docker build -f servicos/Dockerfile --build-arg SERVICO=gateway -t central-demo/gateway:demo .
   docker build -f apps/web/Dockerfile -t central-demo/web:demo .
   docker save central-demo/{identidade,equipe,execucao,desenvolvimento,gateway,web}:demo | gzip |
     ssh root@<ip> 'gunzip | docker load'
   ```

   Num Mac com Apple Silicon, acrescente `--platform linux/amd64` a cada `docker build`: o Droplet é x86.

3. Rode de novo: `ssh -t root@<ip> IMAGENS_PRONTAS=1 bash subir.sh`. Desta vez ele sobe sem build e carrega o seed.

## Remoção

Na data combinada:

1. No servidor: `bash /opt/central-demo/infra/demo/remover.sh` (pede para digitar `REMOVER`). Derruba a stack
   **apagando os volumes** (bancos e fila), as imagens, o código, os segredos e a deploy key local. Ele só roda na
   cópia do servidor (`/opt/central-demo`): num clone de desenvolvimento, recusa, para não apagar o repositório.
2. A sua parte:
   - [ ] **DigitalOcean:** destruir o Droplet (**Destroy**) e conferir que não sobrou volume nem snapshot. É isso que
         para a cobrança.
   - [ ] **Cloudflare Zero Trust:** apagar o túnel `central-demo` (Networks > Tunnels) e a aplicação
         `Central (demonstração)` (Access > Applications).
   - [ ] **Cloudflare DNS:** apagar o registro `central-demo`, se ficou algum.
   - [ ] **GitHub:** apagar a deploy key `central-demo` (Settings > Deploy keys).
   - [ ] Registrar aqui a data em que a remoção foi feita: \_\_/\_\_/\_\_\_\_.

Com o Droplet destruído e a aplicação do Access apagada, os e-mails das duas contas saem dos dois lugares onde
estavam.

## Problemas comuns

| Sintoma                                     | Causa provável e o que fazer                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Erro 1033 ou "túnel indisponível"           | O cloudflared não está rodando ou o token está errado: `docker compose ... logs cloudflared` (comando completo acima).                                                                                                                                                                                                                                                                           |
| Erro 502 da Cloudflare                      | O hostname público aponta para outro destino: confira `HTTP` e `proxy:8080` no túnel.                                                                                                                                                                                                                                                                                                            |
| Tela quebrada, erros de CSP no navegador    | Rocket Loader ou ofuscação de e-mail ligados para o subdomínio (seção 2).                                                                                                                                                                                                                                                                                                                        |
| "Link inválido ou vencido" ao definir senha | O link vale 1 hora e uma vez só: gere outro com o `link.sh`.                                                                                                                                                                                                                                                                                                                                     |
| O `subir.sh` parou na deploy key            | A chave não foi cadastrada no repositório certo, ou foi colada pela metade. Confira e tecle Enter de novo.                                                                                                                                                                                                                                                                                       |
| Serviço "não ficou saudável"                | Veja o log do serviço (`... logs <serviço>`). Rodar o `subir.sh` de novo é seguro: ele pula o que já está feito.                                                                                                                                                                                                                                                                                 |
| O build fica parado no `npm ci`, sem CPU    | Os containers do build sem rede. Não acontece no Droplet; acontece em VM local ou atrás de VPN. Teste com `docker run --rm alpine wget -qO- https://registry.npmjs.org`. Se o DNS falha, ponha `"dns": ["1.1.1.1"]` em `/etc/docker/daemon.json`. Se a `eth0` tem MTU menor que 1500 (`ip link show eth0`), ponha `"mtu": <o valor>`. Depois, `systemctl restart docker` e o `subir.sh` de novo. |
