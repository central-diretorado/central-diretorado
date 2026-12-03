# 0021 — Referências entre serviços só pelo ID, com nomes montados na tela

- Situação: Aceita
- Data: 2026-12-02

## Contexto

As tarefas (tela 07) são o primeiro dado que aponta para registros de **outros serviços**. O serviço de
execução guarda a tarefa; o responsável é uma pessoa da identidade, e o vínculo é uma consultora ou um
potencial da equipe. Cada serviço tem o próprio banco ([0014](0014-banco-por-servico.md)), então não há
chave estrangeira possível entre eles, e a tela precisa mostrar nomes ("Responsável: Ana", "Vínculo:
Bruna"), não IDs.

As próximas telas da execução (agenda, passo a passo, clientes) e da equipe (reativação) vão ter o mesmo
problema. A forma de resolver vira padrão.

## Decisão

- **O dado de outro serviço é guardado só pelo ID.** A tarefa tem `responsavel_id` e
  `vinculo_tipo` + `vinculo_id`. Não há cópia do nome nem chave estrangeira. O banco só garante o formato
  (tipo conhecido, tipo e ID sempre juntos).
- **O nome é montado na tela**, perguntando ao serviço dono **com a sessão de quem está vendo**: a lista de
  pessoas da unidade vem da identidade (`list-members`); os nomes das consultoras e dos potenciais vêm da
  equipe, numa busca em lote (`GET /api/consultoras?ids=...` e `GET /api/potenciais?ids=...`, até 100 IDs).
  Uma página faz no máximo uma chamada por tipo, e não uma por linha. Isso importa porque o gateway limita
  as requisições por IP.
- **O serviço que guarda o ID não consulta o dono na gravação.** A execução não chama a equipe para conferir
  se a consultora existe. Um ID inválido ou de outra unidade é aceito e não causa dano: na tela, ele não ganha
  nome ("Consultora não encontrada"), porque a equipe só devolve registros da unidade da sessão (RLS).
- **A execução ainda não publica nem consome eventos.** O painel lê o resumo das tarefas a cada visita, e
  nenhum outro serviço precisa reagir a elas. O evento `tarefa.concluida` entra quando aparecer quem o
  consuma.

## Alternativas consideradas

- **Copiar o nome para a tarefa** (desnormalizar), atualizando-o pelos eventos `consultora.atualizada`: a
  tela ficaria mais simples, mas a execução passaria a guardar dado pessoal que não é dela (LGPD: mais um
  lugar para corrigir e apagar), dependeria do RabbitMQ desde o primeiro dia e mostraria nome velho sempre que
  um evento atrasasse.
- **Conferir o ID no serviço dono antes de gravar** (chamada síncrona da execução para a equipe): cria
  acoplamento em tempo de execução (a equipe fora do ar impede criar tarefa) e exigiria um canal interno de
  serviço para serviço com outra credencial. O ganho seria evitar um ID órfão, que já é inofensivo.
- **Buscar cada nome por ID** (`GET /api/consultoras/:id` por linha): até 20 chamadas por página, cada uma
  com troca de token no gateway; esgota o limite de requisições de quem navega rápido.
- **Compor no gateway** (um endpoint agregador de tarefas com nomes): o gateway passaria a conhecer regras de
  negócio. Pode ser revisto se o app precisar da mesma composição e ela ficar repetida.

## Consequências

- A execução não depende da equipe nem da identidade para funcionar, e as telas seguem a mesma regra: a queda
  de um serviço só tira da página a parte que vem dele.
  - Se a equipe cair, as tarefas abrem com "Nome indisponível no momento" no lugar dos nomes, e o formulário
    mantém o vínculo.
  - Se a execução cair, o painel e os perfis abrem com um aviso no lugar das tarefas.
  - Na web, quem faz isso é `buscarNaApiSeDisponivel` (`apps/web/src/lib/api-servidor.ts`). Só uma falha do
    serviço (5xx) vira aviso; um 4xx continua sendo erro, porque indica defeito na própria página.
- O formulário sempre mantém o vínculo atual entre as opções, mesmo sem nome. Sem isso, o campo cairia em "Sem
  vínculo" e salvar apagaria o vínculo sem ninguém pedir.
- Remover uma consultora (hoje ela só é arquivada) ou tirar uma pessoa da unidade não quebra a tarefa: a
  tela mostra "Pessoa sem acesso à unidade" e o formulário mantém o valor até alguém trocar.
- Toda tela que mostra referências precisa buscar os nomes. `apps/web/src/lib/referencias.ts` (antes
  `lib/tarefas.ts`) concentra isso para as tarefas e a agenda, e serve de modelo para as próximas telas.
- O filtro `ids` nas listas da equipe vira parte do contrato público da API e precisa continuar limitado
  (100 IDs, só da unidade da sessão).
