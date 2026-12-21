#!/usr/bin/env bash
# Remove o ambiente de DEMONSTRAÇÃO do Droplet: o mesmo infra/demo/remover-local.sh (stack, volumes com os bancos e a
# fila, segredos), mais o que só existe no servidor: todas as imagens e o cache do build, o agendamento da manutenção e
# o código. Guia e checklist completo: docs/guias/demonstracao.md
#
# Uso, do seu computador:   ssh -t root@<ip> bash /opt/central-demo/infra/demo/remover.sh
# Depois, a remoção continua no painel (o script lista os passos no fim): Droplet, túnel, Access e DNS.
set -euo pipefail
ESPERADO="${DESTINO:-/opt/central-demo}" # o mesmo padrão do subir.sh
DESTINO="$(cd "$(dirname "$0")/../.." && pwd)"
[[ $EUID -eq 0 ]] || { echo 'Rode como root.' >&2; exit 1; }
# Trava: o script apaga a pasta onde está. Rodado num clone de desenvolvimento, apagaria o repositório local.
if [[ "$DESTINO" != "$ESPERADO" ]]; then
  echo "Este script só remove a cópia do servidor ($ESPERADO), e está em $DESTINO." >&2
  echo "No seu computador, use o infra/demo/remover-local.sh. Se o subir.sh usou outra pasta, rode com DESTINO=$DESTINO." >&2
  exit 1
fi

echo "Isto APAGA de vez os dados da demonstração neste servidor (bancos, fila, segredos, imagens e código)."
if [[ "${CONFIRMAR:-}" != REMOVER ]]; then
  read -rp 'Digite REMOVER para continuar: ' resposta
  [[ "$resposta" == REMOVER ]] || { echo 'Cancelado.'; exit 1; }
fi

# Primeiro o agendamento: senão a manutenção poderia subir um container no meio da remoção.
rm -f /etc/cron.d/central-demo-manutencao
CONFIRMAR=REMOVER bash "$DESTINO/infra/demo/remover-local.sh" >/dev/null
# O Droplet só existe para a demonstração: todas as imagens saem (PostgreSQL, RabbitMQ, Caddy, MinIO, Node) e o cache
# do build também.
docker image prune --all --force >/dev/null
docker builder prune --all --force >/dev/null
cd /
rm -rf "$DESTINO" /root/subir.sh

cat <<'EOF'

Servidor limpo. Falta a sua parte (docs/guias/demonstracao.md, "Remoção"):
  [ ] DigitalOcean: destruir o Droplet (Destroy) e conferir que nenhum volume ou snapshot ficou para trás.
  [ ] Cloudflare Zero Trust: apagar o túnel (Networks > Tunnels) e a aplicação do Access.
  [ ] Cloudflare DNS: apagar o registro do subdomínio da demonstração, se ficou algum.
  [ ] Registrar a data da remoção no guia.
EOF
