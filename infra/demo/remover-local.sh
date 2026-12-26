#!/usr/bin/env bash
# Remove o ambiente de DEMONSTRAÇÃO do seu computador (o que o subir-local.sh criou): derruba a stack APAGANDO os
# volumes (bancos e fila), as imagens da demonstração e os segredos gerados. Não toca no repositório nem nas imagens
# que a stack de desenvolvimento também usa (PostgreSQL, RabbitMQ, Caddy). Guia: docs/guias/demonstracao.md
#
# Uso, no Git Bash, na raiz do repositório:   bash infra/demo/remover-local.sh
set -euo pipefail
cd "$(dirname "$0")/../.."

echo 'Isto APAGA de vez os dados da demonstração neste computador (bancos, fila e segredos).'
if [[ "${CONFIRMAR:-}" != REMOVER ]]; then
  read -rp 'Digite REMOVER para continuar: ' resposta
  [[ "$resposta" == REMOVER ]] || { echo 'Cancelado.'; exit 1; }
fi

if [[ -f infra/demo/.env.demo ]]; then
  # Um .env.demo de versão antiga (sem as senhas que o compose ganhou depois) faz o compose recusar os arquivos. Sem
  # o `if`, o set -e pararia o script aqui, antes da limpeza pelo rótulo logo abaixo, e nada seria apagado.
  if ! docker compose -f docker-compose.yml -f infra/demo/compose.demo.yml --env-file infra/demo/.env.demo \
    --profile completo --profile tunel down --volumes --remove-orphans 2>/dev/null; then
    echo 'Aviso: o compose recusou o infra/demo/.env.demo (versão antiga?). A limpeza segue pelo rótulo do projeto.'
  fi
fi
# Sem o .env.demo (apagado à mão ou por um git clean), ou com um que o compose recusa, os volumes continuam no disco
# com os dados das contas. Apaga pelo rótulo do projeto, que o compose põe em tudo o que cria.
filtro=label=com.docker.compose.project=central-demo
docker ps -aq --filter "$filtro" | xargs -r docker rm -f >/dev/null
docker volume ls -q --filter "$filtro" | xargs -r docker volume rm >/dev/null
docker network ls -q --filter "$filtro" | xargs -r docker network rm >/dev/null
# Não diz "limpo" com dado da demonstração ainda no disco.
[[ -z "$(docker volume ls -q --filter "$filtro")" ]] ||
  { echo 'ERRO: ainda há volumes da demonstração (docker volume ls). Nada foi dado como limpo.' >&2; exit 1; }
for imagem in identidade equipe execucao desenvolvimento gateway web; do
  docker rmi "central-demo/$imagem:demo" >/dev/null 2>&1 || true
done
# O cloudflared só existe por causa da demonstração.
imagem_tunel=$(grep -oE 'cloudflare/cloudflared:[^ ]+@sha256:[0-9a-f]{64}' infra/demo/compose.demo.yml | head -1 || true)
[[ -z "$imagem_tunel" ]] || docker rmi "$imagem_tunel" >/dev/null 2>&1 || true
rm -rf infra/demo/.env.demo infra/demo/gerado

cat <<'EOF'

Computador limpo. Falta a sua parte (docs/guias/demonstracao.md, "Remoção"):
  [ ] Cloudflare Zero Trust: apagar o túnel (Networks > Tunnels) e a aplicação do Access.
  [ ] Cloudflare DNS: apagar o registro do subdomínio da demonstração, se ficou algum.
  [ ] Registrar a data da remoção no guia.
EOF
