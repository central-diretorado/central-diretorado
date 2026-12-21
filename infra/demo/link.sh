#!/usr/bin/env bash
# Gera um link NOVO de uso único (1 hora) para uma conta da demonstração definir a senha, quando o do subir-local.sh
# expirou ou a pessoa esqueceu a senha (a demonstração não envia e-mail). Guia: docs/guias/demonstracao.md
#
# Uso, na raiz do repositório (Git Bash):   bash infra/demo/link.sh <e-mail da conta>
# No Droplet, do seu computador:            ssh root@<ip> bash /opt/central-demo/infra/demo/link.sh <e-mail da conta>
# O link é SECRETO: mande direto para a pessoa, por canal privado.
set -euo pipefail
[[ $# -eq 1 ]] || { echo "Uso: $0 <e-mail da conta>" >&2; exit 1; }
cd "$(dirname "$0")/../.."
docker compose -f docker-compose.yml -f infra/demo/compose.demo.yml --env-file infra/demo/.env.demo --profile completo \
  run --rm --no-deps -T identidade node dist/scripts/criar-unidade.js --email "$1" --somente-link
