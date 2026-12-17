#!/usr/bin/env bash
# Remove o ambiente de DEMONSTRAÇÃO deste servidor: derruba a stack APAGANDO os volumes (bancos e fila), as imagens,
# o código, os segredos gerados e a deploy key local. Guia e checklist completo: docs/guias/demonstracao.md
#
# Uso, como root no servidor:   bash /opt/central-demo/infra/demo/remover.sh
# Depois, a remoção continua no painel (o script lista os passos no fim): Droplet, túnel, Access, DNS e deploy key.
set -euo pipefail
ESPERADO="${DESTINO:-/opt/central-demo}" # o mesmo padrão do subir.sh
DESTINO="$(cd "$(dirname "$0")/../.." && pwd)"
[[ $EUID -eq 0 ]] || { echo 'Rode como root.' >&2; exit 1; }
# Trava: o script apaga a pasta onde está. Rodado num clone de desenvolvimento, apagaria o repositório local.
if [[ "$DESTINO" != "$ESPERADO" ]]; then
  echo "Este script só remove a cópia do servidor ($ESPERADO), e está em $DESTINO." >&2
  echo "Se o subir.sh usou outra pasta, rode com DESTINO=$DESTINO." >&2
  exit 1
fi

echo "Isto APAGA de vez os dados da demonstração em $DESTINO (bancos, fila, segredos e código)."
if [[ "${CONFIRMAR:-}" != REMOVER ]]; then
  read -rp 'Digite REMOVER para continuar: ' resposta
  [[ "$resposta" == REMOVER ]] || { echo 'Cancelado.'; exit 1; }
fi

cd "$DESTINO"
if [[ -f infra/demo/.env.demo ]]; then
  docker compose -f docker-compose.yml -f infra/demo/compose.demo.yml --env-file infra/demo/.env.demo \
    --profile completo --profile tunel down --volumes --remove-orphans --rmi all
fi
docker builder prune --all --force >/dev/null
# A imagem do Node que o subir.sh usou para gerar os segredos não pertence ao compose: sai à parte.
imagem_node=$(grep -oE 'node:26-alpine@sha256:[0-9a-f]{64}' servicos/Dockerfile | head -1 || true)
[[ -z "$imagem_node" ]] || docker rmi "$imagem_node" >/dev/null 2>&1 || true
cd /
rm -rf "$DESTINO"
rm -f /root/.ssh/central_demo_deploy /root/.ssh/central_demo_deploy.pub
rm -f /etc/cron.d/central-demo-manutencao

cat <<'EOF'

Servidor limpo. Falta a sua parte (docs/guias/demonstracao.md, "Remoção"):
  [ ] DigitalOcean: destruir o Droplet (Destroy) e conferir que nenhum volume ou snapshot ficou para trás.
  [ ] Cloudflare Zero Trust: apagar o túnel (Networks > Tunnels) e a aplicação do Access.
  [ ] Cloudflare DNS: apagar o registro do subdomínio da demonstração, se ficou algum.
  [ ] GitHub: apagar a deploy key "central-demo" (Settings > Deploy keys).
  [ ] Registrar a data da remoção no guia.
EOF
