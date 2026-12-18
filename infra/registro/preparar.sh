#!/bin/sh
# Prepara o registro imutável LOCAL (MinIO; ADR 0032). Roda no compose (serviço registro-preparar) e nos testes da
# identidade, sempre dentro da imagem do MinIO, que traz o `mc`. Pode rodar de novo: não apaga nada.
#
#   1. cria o bucket com Object Lock (o bloqueio só liga na criação; o versionamento vem junto);
#   2. põe a retenção padrão do bucket em modo compliance, 30 dias: um objeto gravado sem retenção própria também
#      fica protegido (a aplicação sempre manda a dela, de 30 dias a 5 anos);
#   3. cria o usuário da APLICAÇÃO, que grava, lê e lista, mas não apaga, não muda a retenção de objeto já gravado
#      nem mexe na configuração do bucket;
#   4. cria o usuário da MANUTENÇÃO de cada serviço que tiver a senha em REGISTRO_MANUTENCAO_<SERVIÇO>_SEGREDO: só
#      grava o registro de exclusões (prefixo exclusoes/).
#
# Em produção não se usa este script: o bucket e a credencial vêm do provedor (docs/guias/deploy.md).
set -eu

: "${REGISTRO_ENDERECO:?}" "${REGISTRO_BUCKET:?}"
: "${REGISTRO_ADMIN_CHAVE:?}" "${REGISTRO_ADMIN_SEGREDO:?}"
: "${REGISTRO_APP_CHAVE:?}" "${REGISTRO_APP_SEGREDO:?}"

export MC_CONFIG_DIR=/tmp/mc-registro
mc alias set registro "$REGISTRO_ENDERECO" "$REGISTRO_ADMIN_CHAVE" "$REGISTRO_ADMIN_SEGREDO" >/dev/null
mc ready registro >/dev/null

mc mb --ignore-existing --with-lock "registro/$REGISTRO_BUCKET"
mc retention set --default COMPLIANCE 30d "registro/$REGISTRO_BUCKET"

# PutObjectRetention é exigida para gravar com retenção (Object Lock); em objeto já gravado, o modo compliance só
# deixa aumentar a retenção, nunca reduzir. Sem DeleteObject, DeleteObjectVersion, PutBucket* e BypassGovernance.
politica=/tmp/mc-registro/politica-aplicacao.json
cat >"$politica" <<FIM
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:PutObject", "s3:PutObjectRetention", "s3:GetObject"],
      "Resource": ["arn:aws:s3:::$REGISTRO_BUCKET/*"]
    },
    {
      "Effect": "Allow",
      "Action": ["s3:ListBucket", "s3:GetBucketObjectLockConfiguration", "s3:GetBucketVersioning"],
      "Resource": ["arn:aws:s3:::$REGISTRO_BUCKET"]
    }
  ]
}
FIM
mc admin policy create registro registro-aplicacao "$politica" >/dev/null
mc admin user add registro "$REGISTRO_APP_CHAVE" "$REGISTRO_APP_SEGREDO" >/dev/null
# Soltar e prender de novo deixa a política ligada uma vez só, mesmo rodando o script outra vez.
mc admin policy detach registro registro-aplicacao --user "$REGISTRO_APP_CHAVE" >/dev/null 2>&1 || true
mc admin policy attach registro registro-aplicacao --user "$REGISTRO_APP_CHAVE" >/dev/null

# Usuário da MANUTENÇÃO de cada serviço (<serviço>-manutencao), só se a senha dele vier: grava o registro de exclusões
# (prefixo exclusoes/) e confere o bloqueio do bucket. Não lê, não lista, não apaga e não grava fora do prefixo
# (ADR 0032, PR 5b). A chave do objeto é fixa (<protocolo>-<serviço>): a regravação recebe 412 e conta como repetição.
politica_manutencao=/tmp/mc-registro/politica-manutencao.json
cat >"$politica_manutencao" <<FIM
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:PutObject", "s3:PutObjectRetention"],
      "Resource": ["arn:aws:s3:::$REGISTRO_BUCKET/exclusoes/*"]
    },
    {
      "Effect": "Allow",
      "Action": ["s3:GetBucketObjectLockConfiguration", "s3:GetBucketVersioning"],
      "Resource": ["arn:aws:s3:::$REGISTRO_BUCKET"]
    }
  ]
}
FIM
mc admin policy create registro registro-manutencao "$politica_manutencao" >/dev/null
for servico in equipe execucao desenvolvimento; do
  case "$servico" in
    equipe) segredo="${REGISTRO_MANUTENCAO_EQUIPE_SEGREDO:-}" ;;
    execucao) segredo="${REGISTRO_MANUTENCAO_EXECUCAO_SEGREDO:-}" ;;
    desenvolvimento) segredo="${REGISTRO_MANUTENCAO_DESENVOLVIMENTO_SEGREDO:-}" ;;
  esac
  [ -n "$segredo" ] || continue
  mc admin user add registro "$servico-manutencao" "$segredo" >/dev/null
  mc admin policy detach registro registro-manutencao --user "$servico-manutencao" >/dev/null 2>&1 || true
  mc admin policy attach registro registro-manutencao --user "$servico-manutencao" >/dev/null
  echo "Usuário da manutenção: $servico-manutencao."
done

echo "Registro imutável pronto: bucket $REGISTRO_BUCKET com Object Lock e o usuário da aplicação."
