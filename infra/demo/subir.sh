#!/usr/bin/env bash
# Sobe o ambiente de DEMONSTRAÇÃO num Ubuntu 24.04 novo (Droplet). NÃO é produção: só dados fictícios.
# Guia completo, com os passos de conta, túnel e Access: docs/guias/demonstracao.md
#
# Uso, como root no servidor (o repositório é privado: o script vai por scp e clona com uma deploy key):
#   scp infra/demo/subir.sh root@<ip>:   &&   ssh -t root@<ip> bash subir.sh   (o -t esconde o token digitado)
#
# O que faz, em ordem (pode rodar de novo: cada passo pula o que já está feito):
#   1. SSH só por chave; firewall (UFW) só com SSH; atualizações de segurança automáticas; swap.
#   2. Docker pelo repositório apt oficial (chave conferida pela impressão digital).
#   3. Deploy key só de leitura (você cadastra no GitHub) e clone em /opt/central-demo.
#   4. Segredos novos, gerados aqui e só aqui (infra/demo/gerar-segredos.mjs).
#   5. Build e subida da stack (perfil completo + túnel), espera os serviços ficarem saudáveis.
#   6. Seed de dados fictícios e links de uso único para as duas contas definirem a senha.
#
# Variáveis opcionais (para teste ou para não responder as perguntas):
#   DEMO_DOMINIO, CLOUDFLARE_TUNNEL_TOKEN, DEMO_CONTA_1_EMAIL, DEMO_CONTA_1_NOME, DEMO_CONTA_2_EMAIL, DEMO_CONTA_2_NOME
#   REPO_URL (padrão: o repositório no GitHub por SSH), BRANCH (padrão: main), DESTINO (padrão: /opt/central-demo)
#   SEM_TUNEL=1   sobe sem o cloudflared (teste local)        SWAP_GB=4   tamanho do swap criado se não houver
#   IMAGENS_PRONTAS=1   não constrói: usa as imagens central-demo/*:demo já carregadas com docker load (guia)
set -euo pipefail

REPO_URL="${REPO_URL:-git@github.com:central-diretorado/central-diretorado.git}"
BRANCH="${BRANCH:-main}"
DESTINO="${DESTINO:-/opt/central-demo}"
SWAP_GB="${SWAP_GB:-4}"
CHAVE_DEPLOY=/root/.ssh/central_demo_deploy
# Impressões digitais publicadas: GitHub (docs.github.com, "GitHub's SSH key fingerprints") e Docker
# (docs.docker.com/engine/install/ubuntu). Se mudarem, o script para em vez de confiar numa chave desconhecida.
DIGITAL_GITHUB_ED25519='SHA256:+DiY3wvvV6TuJJhbpZisF/zLDA0zPMSvHdkr4UvCOqU'
DIGITAL_DOCKER_GPG='9DC858229FC7DD38854AE2D88D81803C0EBFCD88'

passo() { printf '\n==> %s\n' "$*"; }
falhar() { printf '\nERRO: %s\n' "$*" >&2; exit 1; }
perguntar() { # perguntar VAR "texto" [padrão] [secreto]
  local var="$1" texto="$2" padrao="${3:-}" secreto="${4:-}" valor
  [[ -n "${!var:-}" ]] && return 0
  # Sem terminal (ssh sem -t), o read -s não esconde nada: o terminal local mostraria o segredo digitado.
  [[ -z "$secreto" || -t 0 ]] || falhar 'sem terminal para esconder o segredo: conecte com ssh -t.'
  if [[ -n "$secreto" ]]; then read -rsp "$texto: " valor; echo; else read -rp "$texto${padrao:+ [$padrao]}: " valor; fi
  printf -v "$var" '%s' "${valor:-$padrao}"
  export "${var?}"
}

[[ $EUID -eq 0 ]] || falhar 'rode como root (ssh -t root@<ip> bash subir.sh).'
# shellcheck source=/dev/null
. /etc/os-release
[[ "${VERSION_ID:-}" == "24.04" ]] || echo "Aviso: testado no Ubuntu 24.04; este é ${PRETTY_NAME:-desconhecido}."

passo 'Dados da demonstração (ficam só neste servidor)'
perguntar DEMO_DOMINIO 'Subdomínio' 'central-demo.palaciosystems.com.br'
if [[ "${SEM_TUNEL:-}" != 1 ]]; then
  perguntar CLOUDFLARE_TUNNEL_TOKEN 'Token do túnel da Cloudflare (não aparece na tela)' '' secreto
  [[ -n "$CLOUDFLARE_TUNNEL_TOKEN" ]] || falhar 'o token do túnel é obrigatório (ou SEM_TUNEL=1 no teste local).'
fi
perguntar DEMO_CONTA_1_EMAIL 'E-mail da conta 1 (a sua)'
perguntar DEMO_CONTA_1_NOME 'Nome da conta 1'
perguntar DEMO_CONTA_2_EMAIL 'E-mail da conta 2 (a do diretor; vazio = sem segunda conta)'
[[ -n "$DEMO_CONTA_2_EMAIL" ]] && perguntar DEMO_CONTA_2_NOME 'Nome da conta 2'
export DEMO_CONTA_2_NOME="${DEMO_CONTA_2_NOME:-}" CLOUDFLARE_TUNNEL_TOKEN="${CLOUDFLARE_TUNNEL_TOKEN:-}"

# ---- 1. Servidor ------------------------------------------------------------------------------------------------
export DEBIAN_FRONTEND=noninteractive
passo 'Pacotes básicos e atualizações de segurança automáticas'
apt-get update -q
apt-get install -y -q ca-certificates curl git gnupg openssh-client ufw unattended-upgrades
printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' >/etc/apt/apt.conf.d/20auto-upgrades

passo 'SSH só por chave'
if command -v sshd >/dev/null; then
  # Antes de desligar a senha, garante que existe chave: senão o servidor ficaria sem acesso.
  grep -qE '^(ssh-|ecdsa-|sk-)' /root/.ssh/authorized_keys 2>/dev/null ||
    falhar 'o root não tem chave SSH em /root/.ssh/authorized_keys. Crie o Droplet com chave SSH (guia).'
  # Prefixo 00-: no sshd vale a PRIMEIRA definição, e o 50-cloud-init.conf pode ligar a senha.
  cat >/etc/ssh/sshd_config.d/00-central-demo.conf <<'EOF'
# Ambiente de demonstração (infra/demo/subir.sh): só chave, nunca senha.
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
EOF
  # O sshd -t exige /run/sshd. No 24.04 o SSH sobe por socket e a pasta só existe com o serviço no ar.
  install -d -m 0755 /run/sshd
  if ! sshd -t; then
    # Sem apagar, o arquivo inválido impediria o sshd de subir no próximo boot (servidor sem acesso).
    rm -f /etc/ssh/sshd_config.d/00-central-demo.conf
    falhar 'configuração do SSH inválida; o arquivo novo foi apagado e nada foi recarregado.'
  fi
  systemctl reload ssh 2>/dev/null || systemctl reload sshd 2>/dev/null || true
else
  echo 'sshd não instalado (teste local?): passo ignorado.'
fi

passo 'Firewall: só SSH entra'
ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
ufw allow OpenSSH >/dev/null
ufw --force enable >/dev/null || echo 'Aviso: o UFW não ligou (ambiente sem netfilter?). No Droplet ele precisa ligar.'
ufw status | head -5 || true

passo "Swap de ${SWAP_GB} GB (folga para o build das imagens)"
if [[ -z "$(swapon --show --noheadings 2>/dev/null)" ]]; then
  if fallocate -l "${SWAP_GB}G" /swapfile 2>/dev/null && chmod 600 /swapfile && mkswap /swapfile >/dev/null &&
    swapon /swapfile 2>/dev/null; then
    grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >>/etc/fstab
  else
    rm -f /swapfile
    echo 'Aviso: não foi possível criar o swap aqui (teste local?).'
  fi
else
  echo 'Já existe swap.'
fi

# ---- 2. Docker --------------------------------------------------------------------------------------------------
passo 'Docker (repositório apt oficial)'
if ! command -v docker >/dev/null; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  grep -q "^fpr:::::::::${DIGITAL_DOCKER_GPG}:" < <(gpg --show-keys --with-colons /etc/apt/keyrings/docker.asc) ||
    falhar 'a chave do repositório da Docker não confere com a impressão digital publicada.'
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable" \
    >/etc/apt/sources.list.d/docker.list
  apt-get update -q
  apt-get install -y -q docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
systemctl enable --now docker >/dev/null 2>&1 || true
docker version --format 'Docker {{.Server.Version}}' && docker compose version

# ---- 3. Código --------------------------------------------------------------------------------------------------
passo 'Código do repositório'
if [[ "$REPO_URL" == git@github.com:* ]]; then
  install -m 700 -d /root/.ssh
  if [[ ! -f "$CHAVE_DEPLOY" ]]; then
    ssh-keygen -q -t ed25519 -N '' -C 'central-demo-deploy-somente-leitura' -f "$CHAVE_DEPLOY"
  fi
  if ! grep -q '^github.com ssh-ed25519 ' /root/.ssh/known_hosts 2>/dev/null; then
    recebida=$(ssh-keyscan -t ed25519 github.com 2>/dev/null)
    [[ "$(ssh-keygen -lf - <<<"$recebida" | awk '{print $2}')" == "$DIGITAL_GITHUB_ED25519" ]] ||
      falhar 'a chave SSH recebida do github.com não confere com a impressão digital publicada.'
    echo "$recebida" >>/root/.ssh/known_hosts
  fi
  export GIT_SSH_COMMAND="ssh -i $CHAVE_DEPLOY -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes"
  if ! git ls-remote "$REPO_URL" HEAD >/dev/null 2>&1; then
    echo
    echo 'Cadastre esta chave como DEPLOY KEY do repositório (Settings > Deploy keys > Add deploy key),'
    echo 'com o título "central-demo" e SEM marcar "Allow write access":'
    echo
    cat "$CHAVE_DEPLOY.pub"
    echo
    read -rp 'Depois de cadastrar, tecle Enter para continuar... ' _
    git ls-remote "$REPO_URL" HEAD >/dev/null || falhar 'o GitHub ainda recusa a chave. Confira a deploy key.'
  fi
fi
if [[ -d "$DESTINO/.git" ]]; then
  git -C "$DESTINO" fetch -q --depth 1 origin "$BRANCH" && git -C "$DESTINO" checkout -q --detach FETCH_HEAD
else
  git clone -q --depth 1 --branch "$BRANCH" "$REPO_URL" "$DESTINO"
fi
cd "$DESTINO"
echo "Versão: $(git log -1 --format='%h %s')"

COMPOSE=(docker compose -f docker-compose.yml -f infra/demo/compose.demo.yml --env-file infra/demo/.env.demo --profile completo)
[[ "${SEM_TUNEL:-}" == 1 ]] || COMPOSE+=(--profile tunel)

# ---- 4. Segredos ------------------------------------------------------------------------------------------------
passo 'Segredos novos (só neste servidor)'
if [[ -f infra/demo/.env.demo ]]; then
  echo 'Já existem (infra/demo/.env.demo): mantidos, porque os bancos foram criados com eles.'
else
  imagem_node=$(grep -oE 'node:26-alpine@sha256:[0-9a-f]{64}' servicos/Dockerfile | head -1)
  docker run --rm -v "$DESTINO:/repo" -w /repo \
    -e DEMO_DOMINIO -e CLOUDFLARE_TUNNEL_TOKEN \
    -e DEMO_CONTA_1_EMAIL -e DEMO_CONTA_1_NOME -e DEMO_CONTA_2_EMAIL -e DEMO_CONTA_2_NOME \
    "$imagem_node" node infra/demo/gerar-segredos.mjs
fi

# ---- 5. Stack ---------------------------------------------------------------------------------------------------
if [[ "${IMAGENS_PRONTAS:-}" == 1 ]]; then
  passo 'Subida com as imagens já carregadas (sem build)'
  for imagem in identidade equipe execucao desenvolvimento gateway web; do
    docker image inspect "central-demo/$imagem:demo" >/dev/null 2>&1 ||
      falhar "falta a imagem central-demo/$imagem:demo. Carregue com docker load (guia, Tamanho do Droplet)."
  done
  "${COMPOSE[@]}" up -d --no-build
else
  passo 'Build e subida (o primeiro build leva alguns minutos)'
  "${COMPOSE[@]}" up -d --build
fi

passo 'Esperando os serviços ficarem saudáveis'
for servico in identidade equipe execucao desenvolvimento gateway web; do
  for _ in $(seq 1 120); do
    estado=$(docker inspect -f '{{.State.Health.Status}}' "$("${COMPOSE[@]}" ps -q "$servico")" 2>/dev/null || true)
    [[ "$estado" == healthy ]] && break
    sleep 5
  done
  [[ "$estado" == healthy ]] || falhar "$servico não ficou saudável. Veja: ${COMPOSE[*]} logs $servico"
  echo "  $servico: ok"
done

# ---- 6. Seed ----------------------------------------------------------------------------------------------------
passo 'Dados fictícios'
seed() { "${COMPOSE[@]}" run --rm --no-deps -T "$@" node dist-demo/demo/semear-demo.js; }
saida_identidade=$(seed -e DEMO_CONTA_1_EMAIL -e DEMO_CONTA_1_NOME -e DEMO_CONTA_2_EMAIL -e DEMO_CONTA_2_NOME identidade)
valor() { sed -n "s/^$1=//p" <<<"$saida_identidade" | head -1; }
export DEMO_UNIDADE_ID DEMO_USUARIO_ID DEMO_USUARIO_NOME
DEMO_UNIDADE_ID=$(valor DEMO_UNIDADE_ID)
DEMO_USUARIO_ID=$(valor DEMO_USUARIO_ID)
DEMO_USUARIO_NOME=$(valor DEMO_USUARIO_NOME)
[[ -n "$DEMO_UNIDADE_ID" ]] || falhar "o seed da identidade não informou a unidade: $saida_identidade"
for servico in equipe execucao desenvolvimento; do
  seed -e DEMO_UNIDADE_ID -e DEMO_USUARIO_ID -e DEMO_USUARIO_NOME "$servico"
done

# ---- 7. Manutenção ----------------------------------------------------------------------------------------------
# A rotina de retenção e de pedidos de titulares (ADR 0029 e 0032) roda a cada 15 minutos, um serviço por vez, com o
# papel <serviço>_manutencao. A saída (só códigos de erro, sem dado pessoal) vai para o syslog: journalctl -t central-demo.
passo 'Manutenção a cada 15 minutos (cron)'
manutencao="cd $DESTINO && docker compose -f docker-compose.yml -f infra/demo/compose.demo.yml --env-file infra/demo/.env.demo"
{
  echo '# Gerado por infra/demo/subir.sh. Sai com o infra/demo/remover.sh.'
  echo 'SHELL=/bin/bash'
  echo "*/15 * * * * root for s in equipe execucao desenvolvimento; do $manutencao run --rm --no-deps -T manutencao-\$s; done 2>&1 | logger -t central-demo"
} >/etc/cron.d/central-demo-manutencao
chmod 644 /etc/cron.d/central-demo-manutencao

passo 'Pronto'
echo "Endereço: https://${DEMO_DOMINIO} (só depois de configurar o túnel e o Access, guia)."
echo 'O seu link para definir a senha (SECRETO, uso único, vale 1 hora):'
grep -A1 '^Link para ' <<<"$saida_identidade" || true
if [[ -n "$DEMO_CONTA_2_EMAIL" ]]; then
  # O link do diretor não sai aqui: vale 1 hora e venceria antes do uso. É gerado na hora, por canal privado.
  echo
  echo "Link do diretor: gere na hora em que ele for usar (vale 1 hora), e mande por canal privado:"
  echo "  bash $DESTINO/infra/demo/link.sh $DEMO_CONTA_2_EMAIL"
fi
echo
echo "Link novo (vencido ou senha esquecida): bash $DESTINO/infra/demo/link.sh <e-mail>"
echo "Remoção (na data combinada): bash $DESTINO/infra/demo/remover.sh"
