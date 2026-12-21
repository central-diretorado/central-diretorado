#!/usr/bin/env bash
# Sobe o ambiente de DEMONSTRAÇÃO num Ubuntu 24.04 novo (Droplet). NÃO é produção: só dados fictícios.
# Guia completo, com os passos da DigitalOcean, do túnel e do Access: docs/guias/demonstracao.md
#
# Uso, do seu computador, na raiz do repositório (o -t dá um terminal à sessão: sem ele, o token apareceria na tela):
#   scp infra/demo/subir.sh root@<ip>:   &&   ssh -t root@<ip> bash subir.sh
#
# O que faz, em ordem (pode rodar de novo: cada passo pula o que já está feito, e segredos e dados ficam):
#   1. SSH só por chave; firewall (UFW) só com SSH; atualizações de segurança automáticas; swap.
#   2. Docker pelo repositório apt oficial (chave conferida pela impressão digital).
#   3. Clone do repositório (público, por HTTPS, só leitura) em /opt/central-demo.
#   4. O mesmo infra/demo/subir-local.sh da opção local: pergunta subdomínio, token e contas, gera segredos novos (só
#      aqui), constrói as imagens uma por vez, sobe a stack com o túnel e carrega os dados fictícios.
#   5. Manutenção dos dados pessoais a cada 15 minutos (cron).
#
# Variáveis opcionais: as do subir-local.sh (DEMO_DOMINIO, DEMO_CONTA_1_EMAIL etc.; nunca passe o token assim, ele
# ficaria no histórico do shell) e BRANCH (padrão: main), DESTINO (padrão: /opt/central-demo), SWAP_GB (padrão: 4).
set -euo pipefail

REPO_URL='https://github.com/central-diretorado/central-diretorado.git'
BRANCH="${BRANCH:-main}"
DESTINO="${DESTINO:-/opt/central-demo}"
SWAP_GB="${SWAP_GB:-4}"
# Impressão digital publicada da chave do repositório apt da Docker (docs.docker.com/engine/install/ubuntu). Se mudar,
# o script para em vez de confiar numa chave desconhecida.
DIGITAL_DOCKER_GPG='9DC858229FC7DD38854AE2D88D81803C0EBFCD88'

passo() { printf '\n==> %s\n' "$*"; }
falhar() { printf '\nERRO: %s\n' "$*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || falhar 'rode como root (ssh -t root@<ip> bash subir.sh).'
[[ -t 0 ]] || falhar 'sem terminal: conecte com ssh -t, senão o token digitado apareceria na tela.'
# shellcheck source=/dev/null
. /etc/os-release
[[ "${VERSION_ID:-}" == "24.04" ]] || echo "Aviso: feito para o Ubuntu 24.04; este é ${PRETTY_NAME:-desconhecido}."

# ---- 1. Servidor ------------------------------------------------------------------------------------------------
export DEBIAN_FRONTEND=noninteractive
passo 'Pacotes básicos e atualizações de segurança automáticas'
apt-get update -q
apt-get install -y -q ca-certificates curl git gnupg ufw unattended-upgrades
printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' >/etc/apt/apt.conf.d/20auto-upgrades

passo 'SSH só por chave'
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

passo 'Firewall: só SSH entra'
ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
ufw allow OpenSSH >/dev/null
ufw --force enable >/dev/null
ufw status | head -5

passo "Swap de ${SWAP_GB} GB (folga para o build das imagens)"
if [[ -z "$(swapon --show --noheadings)" ]]; then
  fallocate -l "${SWAP_GB}G" /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >>/etc/fstab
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
systemctl enable --now docker >/dev/null
docker version --format 'Docker {{.Server.Version}}' && docker compose version

# ---- 3. Código --------------------------------------------------------------------------------------------------
# O repositório é público (ADR 0022): o clone por HTTPS não precisa de chave, e o servidor não consegue escrever nele.
passo 'Código do repositório'
if [[ -d "$DESTINO/.git" ]]; then
  # O .env.demo e a pasta gerado/ ficam fora do git: a atualização não toca nos segredos.
  git -C "$DESTINO" fetch -q --depth 1 origin "$BRANCH" && git -C "$DESTINO" checkout -q --detach FETCH_HEAD
else
  git clone -q --depth 1 --branch "$BRANCH" "$REPO_URL" "$DESTINO"
fi
cd "$DESTINO"
echo "Versão: $(git log -1 --format='%h %s')"

# ---- 4. Stack ---------------------------------------------------------------------------------------------------
DEMO_NO_SERVIDOR=1 bash infra/demo/subir-local.sh

# ---- 5. Manutenção ----------------------------------------------------------------------------------------------
# A rotina de retenção e de pedidos de titulares (ADR 0029 e 0032) roda a cada 15 minutos, um serviço por vez, com o
# papel <serviço>_manutencao. A saída (só códigos de erro, sem dado pessoal) vai para o syslog: journalctl -t central-demo.
passo 'Manutenção a cada 15 minutos (cron)'
manutencao="cd $DESTINO && docker compose -f docker-compose.yml -f infra/demo/compose.demo.yml --env-file infra/demo/.env.demo"
{
  echo '# Gerado por infra/demo/subir.sh. Sai com o infra/demo/remover.sh.'
  echo 'SHELL=/bin/bash'
  echo "*/15 * * * * root for s in identidade equipe execucao desenvolvimento; do $manutencao run --rm --no-deps -T manutencao-\$s; done 2>&1 | logger -t central-demo"
} >/etc/cron.d/central-demo-manutencao
chmod 644 /etc/cron.d/central-demo-manutencao

passo 'Próximos passos'
cat <<EOF
Link do diretor: gere na hora em que ele for entrar (vale 1 hora, uso único) e mande por canal privado. Do seu
computador:   ssh root@<ip> bash $DESTINO/infra/demo/link.sh <e-mail do diretor>
O mesmo comando refaz o link de qualquer conta (link vencido ou senha esquecida).

Remoção (na data combinada):   ssh -t root@<ip> bash $DESTINO/infra/demo/remover.sh
Depois, destrua o Droplet no painel da DigitalOcean (guia, "Remoção").
EOF
