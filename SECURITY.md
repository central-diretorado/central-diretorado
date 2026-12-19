# Política de segurança

A Central do Diretorado guarda dados pessoais de consultoras, potenciais e clientes. Levamos qualquer
relato de falha a sério.

## Versões com suporte

O sistema ainda não foi lançado. Só a branch `main` recebe correções de segurança.

## Como reportar uma vulnerabilidade

**Não descreva a falha em issue pública, PR, commit ou grupo de mensagens.** Isso entrega o caminho do
ataque a qualquer pessoa antes de a correção existir.

O repositório é público desde 17/12/2026 ([ADR 0022](docs/adr/0022-seguranca-da-ci.md#repositório-público-atualização-de-17122026)),
mas o código não é aberto. Reporte pelo **relato privado do GitHub**: aba **Security → Report a vulnerability**.
Só quem administra o repositório vê o relato. Os prazos de resposta ainda serão definidos
([pendências](docs/requisitos/pendencias.md)).

Inclua no relato:

- o que é a falha e onde ela está (rota, tela, arquivo);
- os passos para reproduzir;
- o impacto que você enxerga (o que um atacante conseguiria);
- se algum dado real foi visto ou acessado durante o teste.

## O que acontece depois

1. Confirmamos o recebimento e avaliamos a gravidade.
2. A correção é feita num **GitHub Security Advisory** do repositório, com fork privado temporário, e entra com
   teste que reproduz a falha. Ela não aparece em PR público antes de estar pronta para entrar.
3. Se houve exposição de segredo ou de dado, seguimos o roteiro de
   [resposta a incidentes](docs/seguranca/resposta-a-incidentes.md): troca de segredos e avaliação de
   comunicação à ANPD e aos titulares (LGPD, art. 48).
4. Depois que a correção estiver em produção, registramos no [CHANGELOG.md](CHANGELOG.md), sem detalhes
   que ajudem a explorar versões antigas, e damos crédito a quem reportou, se a pessoa quiser.

## Vulnerabilidades das imagens

As imagens dos serviços e da web passam pelo Trivy em todo PR, em todo push na `main` e toda semana
([ADR 0034](docs/adr/0034-trivy-nas-imagens.md)). Como o repositório é público, **a lista de vulnerabilidades
não aparece em issue, log do Actions nem PR**: ali só aparecem o total de HIGH e de CRITICAL com correção
disponível (no PR, também o nome da imagem). A lista diz quais correções as imagens ainda não receberam, e isso
ajudaria quem quer atacar antes de a correção entrar. Ela fica na aba **Security**, que só quem tem escrita no
repositório vê, e qualquer pessoa pode gerá-la rodando o Trivy na própria máquina
([qualidade](docs/guias/qualidade.md#trivy)).

Se você achou uma vulnerabilidade numa imagem que a varredura não pega, reporte pelo relato privado, como acima.

## Regras para testar a segurança

- Teste no **seu ambiente local** (`npm run dev` ou o compose completo). Produção e o ambiente de demonstração só
  com autorização por escrito.
- Não acesse, altere ou guarde dados de outras pessoas. Se encontrar dado pessoal, pare e reporte.
- Sem negação de serviço, engenharia social ou tentativas contra contas de outras pessoas.

## Onde está a documentação de segurança

- [Controles](docs/seguranca/controles.md): o que protege o sistema e onde está testado.
- [Modelo de ameaças](docs/seguranca/modelo-de-ameacas.md): o que defendemos e o que ainda falta.
- [Autenticação](docs/seguranca/autenticacao.md), [logs](docs/seguranca/logs.md),
  [dependências](docs/seguranca/dependencias.md) e [LGPD](docs/seguranca/lgpd.md).
- [Segurança entre serviços](docs/arquitetura/seguranca-entre-servicos.md): gateway, token de contexto e
  chave do gateway.
