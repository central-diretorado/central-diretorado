# Serviço: equipe

Código: `servicos/equipe`. Porta padrão: 3335. Banco: `central_equipe`. Área do PDF: **gestão da equipe**
(consultoras; depois potenciais e reativação).

Só atende requisições com **token de contexto** válido; cada rota exige uma permissão
(`@ExigePermissao`). Publica eventos no RabbitMQ ([arquitetura/eventos.md](../arquitetura/eventos.md)).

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

## Histórico de alterações

Requisito do PDF: "alterar um nome não pode apagar o histórico".

- Um **gatilho no PostgreSQL** (`registrar_auditoria`) grava cada INSERT/UPDATE/DELETE em
  `registro_auditoria` **na mesma transação**, com os dados antes/depois, o usuário e o **nome** dele no momento
  (vindos do token de contexto via variáveis da transação). Nenhuma alteração escapa por esquecimento.
- **Somente acréscimo**: a aplicação pode inserir e ler, nunca alterar nem apagar.
- `GET /api/consultoras/:id/historico` devolve as alterações com os campos que mudaram.
- Retenção: pendente de definição (LGPD), pois o histórico guarda cópias dos dados.

## Eventos publicados

`consultora.criada`, `consultora.atualizada`, `consultora.arquivada`, `consultora.reativada` — sem telefone,
e-mail ou observações. Contrato em `packages/contratos/src/eventos.ts`.

## Variáveis de ambiente

Ver [guias/configuracao.md](../guias/configuracao.md#equipe).
