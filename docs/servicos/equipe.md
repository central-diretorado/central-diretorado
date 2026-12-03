# Serviço: equipe

Código: `servicos/equipe`. Porta padrão: 3335. Banco: `central_equipe`. Área do PDF: **gestão da equipe**
(consultoras e potenciais; em seguida, reativação).

Só atende requisições com **token de contexto** válido; cada rota exige uma permissão
(`@ExigePermissao`). Publica eventos no RabbitMQ ([arquitetura/eventos.md](../arquitetura/eventos.md)).

O painel da web lê os resumos de consultoras e de potenciais a cada visita. Se a equipe cair, ele abre com um
aviso no lugar desses indicadores, e o resto do painel continua
([ADR 0021](../adr/0021-referencias-entre-servicos-por-id.md)).

## Consultoras

Tela 02 do PDF: "cadastro único que conecta todas as outras áreas".

### Regras

- **ID interno estável** (UUID v7 gerado pelo banco): mudar nome ou código nunca muda o ID.
- **Código MK** opcional, único **dentro da unidade** (pode repetir em outra unidade). Base da deduplicação
  na importação futura. Formato provisório: 3–20 letras/números, maiúsculas.
- **Status oficial** opcional: código curto vindo do sistema da Mary Kay (ex.: `A3`, `APN`). Vazio = "A
  confirmar". A lista oficial ainda será validada (pendência), por isso não é uma lista fechada.
- **Iniciadora**: outra consultora **da mesma unidade** (FK composta) e nunca ela mesma.
- **Arquivar em vez de excluir**: a consultora sai das listas de ativas, mas cadastro, histórico e vínculos
  permanecem. A aplicação nem tem permissão de DELETE nessa tabela.
- Telefone guardado só com dígitos; e-mail em minúsculas.

### Permissões

| Ação                   | Permissão             | Diretora | Administrador | Consultora |
| ---------------------- | --------------------- | :------: | :-----------: | :--------: |
| Listar, buscar, resumo | `consultora:ler`      |    ✓     |       ✓       |     —      |
| Criar                  | `consultora:criar`    |    ✓     |       ✓       |     —      |
| Editar                 | `consultora:editar`   |    ✓     |       ✓       |     —      |
| Arquivar/reativar      | `consultora:arquivar` |    ✓     |       ✓       |     —      |
| Ver histórico          | `auditoria:ler`       |    ✓     |       ✓       |     —      |

Rotas: [api/referencia.md](../api/referencia.md#consultoras).

## Potenciais

Tela 03 do PDF: "funil de novas consultoras e acompanhamento das abordagens".

### Regras

- **Etapas** (as do PDF): novo contato, abordado, interessado, apresentação, follow-up, início e arquivado.
  Quem desiste é arquivado (uma etapa), nunca apagado, e pode ser reaberto.
- **"Início" só pela conversão** (`POST /api/potenciais/{id}/conversao`). Numa transação só, com o potencial
  bloqueado, a conversão cria a consultora com nome e contato do potencial (ou vincula uma já cadastrada),
  marca o início (encerrando a próxima ação e o retorno pendentes) e grava os eventos. Ou tudo acontece, ou nada: um código MK repetido desfaz a conversão
  inteira. O banco garante que "início" sempre tem consultora e data, e que um convertido não muda de etapa.
- **Convertido é somente leitura**: o início já foi confirmado e contado; mudanças vão para o cadastro da
  consultora. Uma consultora corresponde a no máximo um potencial, para o mesmo início não contar duas vezes.
  Duas conversões simultâneas do mesmo potencial: uma vence e a outra recebe 409.
- **Contatos** (`interacao_potencial`): dia, canal, resposta, interesse e quem registrou (vindo do token).
  Cada contato pode mudar a etapa, a próxima ação e o próximo retorno do potencial. São **somente acréscimo**:
  a aplicação não tem UPDATE nem DELETE nessa tabela. Dia no futuro é recusado; um contato retroativo entra no
  histórico, mas não "volta" a data do último contato.
- **Retorno atrasado**: próximo contato antes de hoje, com o funil em andamento. A lista padrão é ordenada pelo
  próximo contato, então os atrasados aparecem primeiro.
- **Hoje e mês no fuso da unidade** (`America/Sao_Paulo` para todas, por enquanto; fuso por unidade está nas
  pendências), calculados no próprio banco: lista, filtro e resumo usam a mesma referência.
- **Resumo**: contatos de hoje (a "abordagem diária" do PDF), inícios do mês (conversões confirmadas no mês),
  retornos atrasados, total em andamento e quantidade por etapa. As metas exibidas (10 contatos por dia e
  10 inícios por mês) são as do PDF e ficam provisórias até o módulo de metas torná-las configuráveis.
- **Quem trouxe** (iniciadora do potencial) vira a iniciadora da consultora na conversão; dá para trocar na hora.

### Permissões

| Ação                                   | Permissão                                      | Diretora | Administrador | Consultora |
| -------------------------------------- | ---------------------------------------------- | :------: | :-----------: | :--------: |
| Listar, buscar, resumo, ver contatos   | `potencial:ler`                                |    ✓     |       ✓       |     —      |
| Cadastrar                              | `potencial:criar`                              |    ✓     |       ✓       |     —      |
| Editar, mudar etapa, registrar contato | `potencial:editar`                             |    ✓     |       ✓       |     —      |
| Confirmar início                       | `potencial:converter` **e** `consultora:criar` |    ✓     |       ✓       |     —      |

A consultora ainda não usa o funil: o escopo do acesso individual depende da definição dos papéis
([pendências](../requisitos/pendencias.md)).

Rotas: [api/referencia.md](../api/referencia.md#potenciais).

## Histórico de alterações

Requisito do PDF: "alterar um nome não pode apagar o histórico".

- Um **gatilho no PostgreSQL** (`registrar_auditoria`) grava cada INSERT/UPDATE/DELETE em
  `registro_auditoria` **na mesma transação**, com os dados antes/depois, o usuário e o **nome** dele no momento
  (vindos do token de contexto via variáveis da transação). Nenhuma alteração escapa por esquecimento.
- **Somente acréscimo**: a aplicação pode inserir e ler, nunca alterar nem apagar.
- `GET /api/consultoras/:id/historico` devolve as alterações com os campos que mudaram.
- O cadastro de potenciais tem o mesmo gatilho. Os contatos não precisam: a tabela deles já é o histórico.
- Retenção: pendente de definição (LGPD), pois o histórico guarda cópias dos dados.

## Eventos publicados

`consultora.criada`, `consultora.atualizada`, `consultora.arquivada`, `consultora.reativada` — sem telefone,
e-mail ou observações. `potencial.convertido` (início confirmado) leva só ids e datas. Contrato em
`packages/contratos/src/eventos.ts`.

## Variáveis de ambiente

Ver [guias/configuracao.md](../guias/configuracao.md#equipe).
