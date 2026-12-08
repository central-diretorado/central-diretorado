# Serviço: desenvolvimento

Código: `servicos/desenvolvimento`. Porta padrão: 3337. Banco: `central_desenvolvimento`. Área do PDF:
**desenvolvimento** (Universidade MK; em seguida, trilhas individuais e metas).

Só atende requisições com **token de contexto** válido; cada rota exige uma permissão (`@ExigePermissao`). Ainda
**não usa a mensageria**: a Universidade MK não precisa reagir a eventos, e o painel lê o resumo na hora
([ADR 0026](../adr/0026-universidade-mk-no-servico-de-desenvolvimento.md)).

## Universidade MK

Tela 09 do PDF: "7 cursos oficiais com categoria (permitir novos); vínculo individual; status (sem registro, não
realizado, concluído) com data e observações; progresso e filtros". Critério de aceite: "marcar curso de uma
consultora não altera as outras".

### Regras

- **Catálogo da unidade**, que começa vazio. Cada curso tem título e categoria.
- **Cursos oficiais**: os 7 do PDF, com a categoria confirmada pela diretora em 05/12/2026 (lista em
  [telas.md](../requisitos/telas.md#o-que-cada-tela-precisa-do-pdf) e `CURSOS_OFICIAIS` nos contratos). Entram quando
  a unidade pede, pelo botão do catálogo, e só os que faltam. Pedir de novo não duplica nada.
- **Cursos novos** ("permitir novos"): mesmo cadastro, com título e categoria.
- **Categorias**: Negócio, Produtos, Carreira, Digital, Liderança e Início. Categoria nova muda o contrato.
- **Título único na unidade**, sem diferença de maiúsculas e contando os arquivados (409 `CURSO_DUPLICADO`). É por
  ele que um curso oficial já presente não entra de novo.
- **Até 100 cursos por unidade**, arquivados inclusive (409 `LIMITE_DE_CURSOS`). Assim o catálogo vem inteiro numa
  resposta.
- **Arquivar** tira o curso do catálogo e preserva os registros. Arquivado é somente leitura (409
  `CURSO_ARQUIVADO`); para mudar, desarquive. Ninguém apaga curso: a aplicação nem tem permissão de DELETE.
- **Registro por consultora** ("vínculo individual"): um por curso e consultora.
  - Status: sem registro, não realizado ou concluído, com observações (até 1000 caracteres).
  - **Sem registro é o padrão**: quem nunca teve o curso marcado está "sem registro", sem que nada seja gravado.
    Por isso toda consultora tem todos os cursos, inclusive as novas e os cursos novos.
  - Marcar de novo **substitui** o registro (as observações também). O histórico de alterações guarda o anterior.
  - **Concluído** leva o dia da conclusão. Sem dia, vale hoje no fuso da unidade; no futuro, recusado com
    `DATA_NO_FUTURO`. Os outros status não têm dia.
  - Marcar uma consultora não muda as outras: cada uma tem o próprio registro.
  - A consultora é guardada só pelo ID ([ADR 0021](../adr/0021-referencias-entre-servicos-por-id.md)). O serviço não
    consulta a equipe: as telas partem da lista de consultoras da equipe.
- **Progresso**:
  - por curso: quantas consultoras concluíram e quantas estão como não realizado. A conta inclui consultoras
    arquivadas que tinham registro;
  - por consultora (perfil): cursos concluídos entre os cursos do catálogo.
- **Resumo**: cursos no catálogo e conclusões com data no mês (o indicador "cursos concluídos" do painel).
- **Alterações simultâneas**: alterar o curso bloqueia a linha; marcar status bloqueia o curso só contra o
  arquivamento, então várias marcações correm juntas. Duas marcações da mesma consultora ao mesmo tempo terminam num
  registro só.
- O banco também garante a coerência: "concluído" se e somente se houver dia; status e categoria conhecidos; um
  registro por curso e consultora; registro sempre de curso da mesma unidade (chave estrangeira composta).

### Telas

- **Universidade MK** (`/universidade`): o catálogo, com filtros por categoria e situação, e quantas consultoras
  concluíram cada curso. Com cursos oficiais faltando, aparece o botão para incluí-los.
- **Curso** (`/universidade/:id`): dados do curso, arquivar e desarquivar, e a lista das consultoras não arquivadas
  com o status de cada uma e o formulário para marcar. O filtro por status vale para a página de 100 consultoras.
- **Perfil da consultora**: seção "Universidade MK" com o progresso dela e o status em cada curso, com a marcação.
  Consultora arquivada fica só para consulta.
- **Painel**: cartão "Cursos concluídos no mês".

### Permissões

| Ação                                        | Permissão         | Diretora | Administrador | Consultora |
| ------------------------------------------- | ----------------- | :------: | :-----------: | :--------: |
| Catálogo, curso, registros, resumo          | `curso:ler`       |    ✓     |       ✓       |     —      |
| Criar curso, incluir os oficiais            | `curso:criar`     |    ✓     |       ✓       |     —      |
| Editar, arquivar e desarquivar curso        | `curso:editar`    |    ✓     |       ✓       |     —      |
| Marcar o status de um curso para consultora | `curso:registrar` |    ✓     |       ✓       |     —      |

A consultora ainda não vê os próprios cursos: depende do acesso individual ([pendências](../requisitos/pendencias.md)).

Rotas: [api/referencia.md](../api/referencia.md#universidade-mk).

### O que falta

- A consultora ver e marcar os próprios cursos, com o acesso individual.
- Link de cada curso na plataforma oficial, se a diretora quiser.
- Universidade MK no app (Expo).

## Histórico de alterações

Mesmo mecanismo da equipe ([servicos/equipe.md](equipe.md#histórico-de-alterações)): o gatilho
`registrar_auditoria` grava cada INSERT/UPDATE/DELETE das tabelas `curso` e `registro_de_curso` em
`registro_auditoria`, na mesma transação, com quem alterou (vindo do token). A aplicação só insere e lê o histórico,
nunca altera nem apaga. Ainda não há rota para ler o histórico de um curso ou de um registro; ela entra quando a tela
precisar.

## Variáveis de ambiente

Ver [guias/configuracao.md](../guias/configuracao.md#desenvolvimento).
