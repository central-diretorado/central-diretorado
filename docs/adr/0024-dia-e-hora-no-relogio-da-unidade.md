# 0024 — Dia e hora da agenda no relógio da unidade, sem fuso no valor

- Situação: Aceita
- Data: 2026-12-03

## Contexto

A agenda (tela 08) guarda compromissos marcados para frente: "entrevista de início no dia 10, das 14:00 às
15:00". Alguns não têm horário: valem para o dia inteiro, sem hora marcada.

Há duas formas de guardar isso:

- **um instante** (`timestamptz`, um ponto no tempo em UTC); ou
- **o dia e a hora do relógio** de quem marcou, sem fuso no valor (`date` + `time`).

Pesam na escolha:

- Todas as unidades usam o mesmo fuso por enquanto (`America/Sao_Paulo`, em `FUSO_HORARIO_DA_UNIDADE`). Fuso por
  unidade está nas [pendências](../requisitos/pendencias.md).
- O Brasil acabou com o horário de verão em 2019, mas ele já voltou e mudou de datas várias vezes, por decreto. Um
  compromisso marcado para as 14:00 tem de continuar às 14:00 se a regra mudar depois de marcado.
- As tarefas já guardam o prazo como `date`, e o "hoje" de tarefas e potenciais é calculado no fuso da unidade
  ([execução](../servicos/execucao.md), [equipe](../servicos/equipe.md)).

## Decisão

- **O compromisso guarda o dia e a hora do relógio da unidade.** São três colunas:
  - `data` (`date`);
  - `hora_inicio` e `hora_fim` (`time(0)`, sem fuso).

  A API troca os valores como `"AAAA-MM-DD"` e `"HH:MM"`, sem conversão nenhuma no caminho: o que a pessoa digitou
  é o que fica guardado e o que aparece na tela.

- **Sem início, o compromisso vale para o dia** e aparece antes dos que têm horário. O término é opcional, só
  existe com início e precisa ser depois dele. O compromisso não atravessa a meia-noite: um evento de vários dias
  é registrado um dia por vez. A API valida essas regras, e o banco também, com um CHECK.
- **As datas da agenda vão de 2000 a 2099.** O limite pega o ano digitado errado (0202 em vez de 2026), que
  esconderia o compromisso de qualquer visão da agenda. Também impede que chegue ao banco um ano que ele recusa
  (0000), o que viraria erro 500 em vez de 400.
- **"Hoje" é o do fuso da unidade.**
  - Na web, `hojeNoFuso()` decide onde a agenda abre e quais são os "próximos" compromissos do perfil.
  - No banco, quando um processo do servidor precisar do "hoje" (os lembretes, por exemplo), ele usará o mesmo
    fuso, como as tarefas.
- **O instante só é calculado na saída.** Lembretes e integração de calendário (pendentes) convertem dia e hora em
  instante no momento de agendar o aviso ou de exportar. Na exportação vale o fuso nomeado, por exemplo
  `DTSTART;TZID=America/Sao_Paulo:20261210T140000` num arquivo ICS. Assim vale a regra de fuso em vigor naquele
  momento.

## Alternativas consideradas

- **Guardar um instante (`timestamptz`).** É o certo para o que já aconteceu, e por isso `criado_em`,
  `atualizado_em` e a auditoria continuam assim. Para o que está marcado para frente, tem três problemas:
  - se a regra do fuso mudar depois de marcado, o compromisso muda de hora sozinho;
  - um compromisso sem horário não tem instante;
  - toda consulta por dia precisa converter o fuso, com risco de cair no dia errado perto da meia-noite.
- **Guardar o instante e o nome do fuso juntos.** São duas fontes para a mesma informação, que podem discordar. O
  instante pode ser calculado a partir do dia, da hora e do fuso quando precisar.
- **Permitir atravessar a meia-noite ou durar vários dias.** É raro no domínio: entrevistas, apresentações,
  treinamentos e reuniões duram algumas horas. Complicaria as visões de dia, semana e mês e a regra de coerência
  do banco. Pode ser revisto se aparecer a necessidade, por exemplo uma convenção de três dias.

## Consequências

- A tela mostra exatamente o que foi digitado. Uma mudança futura nas regras de fuso não altera nenhum
  compromisso.
- O valor só faz sentido junto com a unidade: "14:00" é 14:00 no relógio dela. A documentação da API diz isso.
- Se uma unidade em outro fuso entrar, os compromissos dela já estarão no relógio dela. Muda só o fuso usado para
  o "hoje" e para os lembretes. Não há dado para migrar.
- Os lembretes, quando vierem, precisam converter dia e hora em instante perto da hora do aviso, e não no
  cadastro. Converter no cadastro faria o aviso usar a regra de fuso daquele momento, que pode mudar até a data.
- Na web, as contas de semana e mês tratam o dia como texto `"AAAA-MM-DD"` e contam em UTC ao meio-dia
  (`apps/web/src/lib/agenda.ts`), como `somarDias`. O fuso do servidor não muda o dia. A semana começa no
  domingo, como nos calendários do Brasil.
