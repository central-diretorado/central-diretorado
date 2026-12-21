#!/usr/bin/env bash
# Sobe o ambiente de DEMONSTRAÇÃO no seu computador (Docker Desktop), exposto pelo Cloudflare Tunnel com o Cloudflare
# Access na frente. É a opção gratuita: sem servidor, sem porta aberta no roteador. O link só funciona com o computador
# ligado e o Docker Desktop aberto. Guia: docs/guias/demonstracao.md ("Opção gratuita: no seu computador").
#
# Uso, no Git Bash, na raiz do repositório:   bash infra/demo/subir-local.sh
# No Droplet, quem chama é o infra/demo/subir.sh, depois de preparar o servidor (DEMO_NO_SERVIDOR=1).
#
# Faz: confere o Docker e a rede, gera segredos novos (só na primeira vez), constrói e sobe a stack com o cloudflared,
# carrega os dados fictícios e mostra o SEU link para definir a senha. O do diretor sai do link.sh na hora do uso.
# Rodar de novo é seguro: mantém segredos e dados e só sobe o que estiver parado.
#
# Variáveis opcionais (para teste ou para não responder as perguntas):
#   DEMO_DOMINIO, CLOUDFLARE_TUNNEL_TOKEN, DEMO_CONTA_1_EMAIL, DEMO_CONTA_1_NOME, DEMO_CONTA_2_EMAIL, DEMO_CONTA_2_NOME
#   SEM_TUNEL=1   sobe sem o cloudflared (teste sem a Cloudflare)
set -euo pipefail
cd "$(dirname "$0")/../.."

passo() { printf '\n==> %s\n' "$*"; }
falhar() { printf '\nERRO: %s\n' "$*" >&2; exit 1; }
perguntar() { # perguntar VAR "texto" [padrão] [secreto]
  local var="$1" texto="$2" padrao="${3:-}" secreto="${4:-}" valor
  [[ -n "${!var:-}" ]] && return 0
  # Sem terminal, o read -s não esconde nada: o segredo digitado apareceria na tela.
  [[ -z "$secreto" || -t 0 ]] || falhar 'sem terminal para esconder o segredo: rode direto no terminal (no Droplet, ssh -t).'
  # Sem entrada (EOF), o read falha: vira resposta vazia, e as validações seguintes barram o que for obrigatório.
  if [[ -n "$secreto" ]]; then read -rsp "$texto: " valor || valor=; echo; else read -rp "$texto${padrao:+ [$padrao]}: " valor || valor=; fi
  printf -v "$var" '%s' "${valor:-$padrao}"
  export "${var?}"
}

no_servidor="${DEMO_NO_SERVIDOR:-}"
COMPOSE=(docker compose -f docker-compose.yml -f infra/demo/compose.demo.yml --env-file infra/demo/.env.demo --profile completo)
[[ "${SEM_TUNEL:-}" == 1 ]] || COMPOSE+=(--profile tunel)

# ---- 1. Pré-requisitos -------------------------------------------------------------------------------------------
passo 'Docker e rede'
docker info >/dev/null 2>&1 || falhar 'o Docker não responde. Abra o Docker Desktop (ou inicie o serviço) e rode de novo.'
if command -v node >/dev/null; then
  rodar_node() { node "$@"; }
elif [[ -n "$no_servidor" ]]; then
  # O servidor não tem Node instalado (uma dependência a menos para atualizar): o gerar-segredos roda no mesmo
  # node:26-alpine das imagens, fixado por digest no servicos/Dockerfile, num container de uso único.
  imagem_node=$(grep -oE 'node:26-alpine@sha256:[0-9a-f]{64}' servicos/Dockerfile | head -1)
  [[ -n "$imagem_node" ]] || falhar 'não achei a imagem do Node no servicos/Dockerfile.'
  rodar_node() {
    docker run --rm -v "$PWD:/repo" -w /repo -e DEMO_DOMINIO -e CLOUDFLARE_TUNNEL_TOKEN \
      -e DEMO_CONTA_1_EMAIL -e DEMO_CONTA_1_NOME -e DEMO_CONTA_2_EMAIL -e DEMO_CONTA_2_NOME "$imagem_node" node "$@"
  }
else
  falhar 'o Node não está no PATH (é o mesmo do projeto).'
fi
# A rede de borda tem sub-rede fixa (172.28.0.0/24, docker-compose.yml): outra stack com ela impede a subida.
for rede in $(docker network ls -q); do
  nome=$(docker network inspect -f '{{.Name}}' "$rede")
  [[ "$nome" == central-demo_* ]] && continue
  if grep -q '172\.28\.0\.0/24' <<<"$(docker network inspect -f '{{range .IPAM.Config}}{{.Subnet}} {{end}}' "$rede")"; then
    falhar "a rede $nome (outra stack) usa a mesma sub-rede da demonstração. Derrube-a antes (docker compose down)."
  fi
done

# ---- 2. Segredos -------------------------------------------------------------------------------------------------
passo 'Segredos novos (só neste computador, fora do git)'
if [[ -f infra/demo/.env.demo ]]; then
  echo 'Já existem (infra/demo/.env.demo): mantidos, porque os bancos foram criados com eles.'
  # O seed precisa das contas; na segunda vez elas vêm do .env.demo, sem perguntar de novo.
  token_informado="${CLOUDFLARE_TUNNEL_TOKEN:-}"
  # shellcheck source=/dev/null
  set -a && . infra/demo/.env.demo && set +a
  senhas_do_registro=(SENHA_REGISTRO_ADMIN SENHA_REGISTRO_IDENTIDADE SENHA_REGISTRO_MANUTENCAO_EQUIPE
    SENHA_REGISTRO_MANUTENCAO_EXECUCAO SENHA_REGISTRO_MANUTENCAO_DESENVOLVIMENTO)
  faltando=0
  for var in "${senhas_do_registro[@]}"; do if [[ -z "${!var:-}" ]]; then faltando=1; fi; done
  if [[ $faltando == 1 ]]; then
    # .env.demo de antes do registro imutável (o MinIO ainda não subiu com ele) ou dos usuários da manutenção:
    # gerar só as senhas que faltam é seguro, porque o registro-preparar cria o usuário com a senha nova na subida.
    # 24 bytes em base64url (32 caracteres): o MinIO recusa segredo com mais de 40.
    for var in "${senhas_do_registro[@]}"; do
      [[ -n "${!var:-}" ]] && continue
      valor=$(rodar_node -e "process.stdout.write(require('node:crypto').randomBytes(24).toString('base64url'))")
      (umask 077 && printf '%s=%s\n' "$var" "$valor" >>infra/demo/.env.demo)
      export "$var=$valor"
    done
    echo 'Senhas do registro imutável geradas e gravadas no infra/demo/.env.demo.'
  fi
  # Usuário novo no infra/rabbitmq/definicoes.json (ex.: o da identidade) ganha senha; as outras ficam. O RabbitMQ
  # relê as definições na partida: reiniciado aqui, se já existir, antes de os serviços subirem.
  rodar_node infra/demo/gerar-segredos.mjs --mensageria
  # shellcheck source=/dev/null
  set -a && . infra/demo/.env.demo && set +a
  reiniciar_mensageria=1
  if [[ "${SEM_TUNEL:-}" != 1 ]]; then
    # O token passado agora vale mais que o do arquivo, que fica vazio se a primeira subida foi com SEM_TUNEL=1.
    # Sem nenhum dos dois, o cloudflared subiria sem token e reiniciaria sem parar.
    token_do_arquivo="${CLOUDFLARE_TUNNEL_TOKEN:-}"
    CLOUDFLARE_TUNNEL_TOKEN="${token_informado:-$token_do_arquivo}"
    perguntar CLOUDFLARE_TUNNEL_TOKEN 'Token do Cloudflare Tunnel (não aparece na tela)' '' secreto
    [[ -n "$CLOUDFLARE_TUNNEL_TOKEN" ]] || falhar 'o token do túnel é obrigatório (ou SEM_TUNEL=1 para testar sem a Cloudflare).'
    [[ "$CLOUDFLARE_TUNNEL_TOKEN" =~ ^[A-Za-z0-9_=+/.-]+$ ]] || falhar 'CLOUDFLARE_TUNNEL_TOKEN com caracteres inválidos.'
    export CLOUDFLARE_TUNNEL_TOKEN
    if [[ "$CLOUDFLARE_TUNNEL_TOKEN" != "$token_do_arquivo" ]]; then
      # Grava no .env.demo (só o dono lê), para a próxima subida não pedir de novo.
      (
        umask 077
        grep -v '^CLOUDFLARE_TUNNEL_TOKEN=' infra/demo/.env.demo >infra/demo/.env.demo.novo
        printf 'CLOUDFLARE_TUNNEL_TOKEN=%s\n' "$CLOUDFLARE_TUNNEL_TOKEN" >>infra/demo/.env.demo.novo
      )
      mv infra/demo/.env.demo.novo infra/demo/.env.demo
      echo 'Token do túnel gravado no infra/demo/.env.demo.'
    fi
  fi
else
  perguntar DEMO_DOMINIO 'Subdomínio' 'central-demo.palaciosystems.com.br'
  if [[ "${SEM_TUNEL:-}" != 1 ]]; then
    perguntar CLOUDFLARE_TUNNEL_TOKEN 'Token do Cloudflare Tunnel (não aparece na tela)' '' secreto
    [[ -n "$CLOUDFLARE_TUNNEL_TOKEN" ]] || falhar 'o token do túnel é obrigatório (ou SEM_TUNEL=1 para testar sem a Cloudflare).'
  fi
  perguntar DEMO_CONTA_1_EMAIL 'E-mail da conta 1 (a sua)'
  perguntar DEMO_CONTA_1_NOME 'Nome da conta 1'
  perguntar DEMO_CONTA_2_EMAIL 'E-mail da conta 2 (a do diretor; vazio = sem segunda conta)'
  [[ -n "$DEMO_CONTA_2_EMAIL" ]] && perguntar DEMO_CONTA_2_NOME 'Nome da conta 2'
  export DEMO_CONTA_2_NOME="${DEMO_CONTA_2_NOME:-}" CLOUDFLARE_TUNNEL_TOKEN="${CLOUDFLARE_TUNNEL_TOKEN:-}"
  rodar_node infra/demo/gerar-segredos.mjs
fi

# ---- 3. Stack ----------------------------------------------------------------------------------------------------
passo 'Build e subida (o primeiro build leva alguns minutos)'
if [[ -n "${reiniciar_mensageria:-}" && -n "$("${COMPOSE[@]}" ps -q mensageria)" ]]; then
  "${COMPOSE[@]}" restart mensageria
fi
# Uma imagem por vez, com até 3 tentativas. Com as seis em paralelo, cada uma com o seu npm ci, o Docker Desktop
# perdeu conexões com o registro do npm e o build caiu depois de 30 min. Em série ainda caiu uma vez (ETIMEDOUT), e a
# segunda tentativa passou: o cache do npm (--mount=type=cache no Dockerfile) guarda o que já foi baixado. O
# `up --build` abaixo só reaproveita o que foi construído aqui.
for servico in identidade equipe execucao desenvolvimento gateway web; do
  for tentativa in 1 2 3; do
    echo "Imagem: $servico (tentativa $tentativa de 3)"
    "${COMPOSE[@]}" build "$servico" && continue 2
  done
  falhar "o build da imagem $servico falhou 3 vezes. Confira a rede e rode de novo (o que já baixou fica no cache)."
done
"${COMPOSE[@]}" up -d --build --wait --wait-timeout 600

# ---- 4. Seed -----------------------------------------------------------------------------------------------------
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

passo 'Pronto'
echo "Endereço: https://${DEMO_DOMINIO} (com o túnel e o Access configurados, guia)."
echo 'O seu link para definir a senha (SECRETO, uso único, vale 1 hora):'
grep -A1 '^Link para ' <<<"$saida_identidade" || true
# No Droplet, o subir.sh mostra o resto (link do diretor, remoção) com os comandos de lá.
[[ -z "$no_servidor" ]] || exit 0
if [[ -n "${DEMO_CONTA_2_EMAIL:-}" ]]; then
  # O link do diretor não sai aqui: vale 1 hora e venceria antes do uso. É gerado na hora, por canal privado.
  echo
  echo 'Link do diretor: gere na hora em que ele for usar (vale 1 hora), e mande por canal privado:'
  echo "  bash infra/demo/link.sh $DEMO_CONTA_2_EMAIL"
fi
echo
echo 'Mantenha o computador ligado (sem suspensão) e o Docker Desktop aberto enquanto a demonstração estiver no ar.'
echo 'Remoção (na data combinada): bash infra/demo/remover-local.sh'
