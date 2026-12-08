# 0026 — Universidade MK no serviço de desenvolvimento, com catálogo por unidade e "sem registro" por padrão

- Situação: Aceita
- Data: 2026-12-08

## Contexto

A tela 09 do PDF pede a Universidade MK: "7 cursos oficiais com categoria (permitir novos); vínculo individual;
status (sem registro, não realizado, concluído) com data e observações; progresso e filtros". O critério de aceite é
"marcar curso de uma consultora não altera as outras". A diretora confirmou a categoria de cada curso oficial em
05/12/2026.

A visão geral já previa um serviço de **desenvolvimento** para a Universidade MK, as trilhas individuais e as metas
([ADR 0005](0005-microsservicos.md)). Esta é a primeira tela dele. Restavam quatro perguntas:

1. Onde fica o catálogo: no código, igual para todas as unidades, ou no banco, por unidade?
2. Como "toda consultora recebe os cursos" (regras previstas), se as consultoras são de outro serviço?
3. Como mostrar a lista de consultoras de um curso, se este serviço não sabe quem são elas?
4. Como manter as listas com tamanho conhecido, sem paginação em toda tela?

## Decisão

- **Serviço novo `desenvolvimento`**, no molde da execução: porta 3337, banco `central_desenvolvimento`, papéis
  `desenvolvimento_migrador` e `desenvolvimento_app`, rota `/api/cursos` no gateway. Ainda **não usa a mensageria**.
- **O catálogo é da unidade e começa vazio.** Os 7 cursos oficiais, com a categoria confirmada, ficam em
  `CURSOS_OFICIAIS` (`@central/contratos`). Eles só entram quando a unidade pede (`POST /api/cursos/oficiais`, com um
  botão no catálogo), e só os que faltam, pelo título sem diferença de maiúsculas. Pedir de novo não duplica nada.
  Cursos novos entram pelo mesmo cadastro ("permitir novos").
- **Categorias fixas no contrato**: as seis confirmadas (Negócio, Produtos, Carreira, Digital, Liderança e Início).
  Categoria nova é decisão do negócio e entra por mudança no contrato.
- **"Sem registro" é a ausência de registro.** A tabela `registro_de_curso` tem no máximo uma linha por curso e
  consultora. Quem não tem linha está "sem registro". Assim toda consultora tem todos os cursos, inclusive as que
  entrarem depois, sem copiar nada nem consumir `consultora.criada`. Marcar de novo substitui o registro (`PUT`), e o
  histórico de alterações guarda o anterior. A aplicação não apaga registro: para desfazer, volta a "sem registro".
- **A consultora é guardada só pelo ID** ([ADR 0021](0021-referencias-entre-servicos-por-id.md)). A página do curso
  parte da lista da equipe (não arquivadas, 100 por página) e pede os registros só dessas consultoras
  (`?consultoraIds=`, até 100). O perfil da consultora pede os registros dela (`?consultoraId=`).
- **Até 100 cursos por unidade**, arquivados inclusive (`MAXIMO_DE_CURSOS_POR_UNIDADE`, 409 `LIMITE_DE_CURSOS`).
  Com isso, o catálogo e os registros de uma consultora cabem numa resposta, sem paginação. Criar cursos trava o
  catálogo da unidade na transação (trava consultiva do PostgreSQL), para o limite e a inclusão dos oficiais não se
  atropelarem.
- **Curso não é apagado: é arquivado.** Arquivado sai do catálogo, fica somente leitura (409 `CURSO_ARQUIVADO`) e
  mantém os registros.
- **Concluído leva o dia da conclusão**, que não pode estar no futuro (sem dia, vale hoje no fuso da unidade). O
  resumo do painel conta as conclusões com data no mês corrente.

## Alternativas consideradas

- **Catálogo só no código, igual para todas as unidades**: mais simples, mas o PDF pede "permitir novos", e um curso
  novo dependeria de uma versão do sistema.
- **Incluir os 7 oficiais sozinho, na migração ou ao criar a unidade**: presumiria a decisão da unidade e criaria
  dados que ninguém pediu. Com o botão, quem inclui fica no histórico.
- **Criar um registro "sem registro" para cada consultora ao receber `consultora.criada`**: obrigaria o serviço a
  consumir eventos desde o primeiro dia, a tratar duplicatas e atrasos e a criar linhas para cada curso novo. A
  ausência de registro diz o mesmo sem nada disso.
- **Copiar nome e status das consultoras para o desenvolvimento**: mais um lugar com dado pessoal para corrigir e
  apagar (LGPD), e com nome velho sempre que um evento atrasasse (ADR 0021).
- **Categoria em texto livre**: permitiria grafias diferentes para a mesma categoria e quebraria o filtro.

## Consequências

- O serviço não sabe se a consultora existe ou está arquivada. Um ID que não é de consultora da unidade é aceito e
  não aparece em nenhuma tela, porque as telas partem da lista da equipe.
- As contas por curso ("concluído por N") incluem os registros de consultoras arquivadas. A tela avisa.
- O filtro por status na página do curso vale para a página de 100 consultoras carregada. Para mais de 100
  consultoras não arquivadas, a lista é paginada.
- Se a equipe cair, a página do curso abre com um aviso no lugar da lista. Se o desenvolvimento cair, só a seção do
  perfil e o cartão do painel mostram o aviso.
- A consultora ainda não vê os próprios cursos. Isso depende do acesso individual ([pendências](../requisitos/pendencias.md)).
- Quando metas e trilhas chegarem, o serviço passa a consumir eventos (`potencial.convertido` e
  `reativacao.confirmada`), e esta ADR é revista.
  - Revisto em 08/12/2026 pela [ADR 0027](0027-metas-com-fechamento-mensal.md): as metas leem os números na hora e
    gravam o fechamento confirmado do mês, sem consumir eventos.
