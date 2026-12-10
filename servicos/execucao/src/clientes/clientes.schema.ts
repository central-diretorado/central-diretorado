/**
 * Tabelas das CLIENTES (tela 05, a ficha). Regras e decisões: docs/servicos/execucao.md#clientes e ADR 0030.
 *
 * - `cliente`: a ficha. Sem campo de texto livre e sem dado de saúde (LGPD, D5): as opções são fechadas e o CHECK
 *   recusa o que não está na lista do contrato. A confirmação de 18 anos ou mais já nasce NOT NULL, porque a tabela
 *   é nova e não tem dados antigos. A ficha não é apagada pela aplicação: é arquivada.
 * - `consentimento_de_ofertas`: cada concessão e cada revogação, só de acréscimo (a aplicação não tem UPDATE nem
 *   DELETE). Guarda a data e o canal informados, o texto final aceito e quando e por quem o registro foi feito. A
 *   própria tabela é a prova (art. 8º, § 2º, da LGPD): não depende de log com prazo de retenção.
 * - `configuracao_de_clientes`: uma linha por unidade, com o nome que entra no texto do consentimento. Tem `id`
 *   porque o gatilho de auditoria registra `registro_id`.
 */
import { sql } from 'drizzle-orm';
import { boolean, check, date, foreignKey, index, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import {
  CANAIS_DA_CLIENTE,
  NECESSIDADES_DA_PELE,
  PRIMEIRO_DIA_DO_CONSENTIMENTO,
  PRODUTOS_DE_INTERESSE,
  TAMANHO_MAXIMO_DO_NOME_DA_CONSULTORA,
  TIPOS_DE_PELE,
} from '@central/contratos';
import { politicaDeIsolamentoPorUnidade } from '@central/nucleo/banco';

const comFuso = { withTimezone: true } as const;

/** Lista SQL a partir de constantes do contrato (nunca de entrada do usuário). */
const listaSql = (valores: readonly string[]) => sql.raw(valores.map((valor) => `'${valor}'`).join(', '));

export const cliente = pgTable(
  'cliente',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    unidadeId: uuid('unidade_id').notNull(),
    nome: text('nome').notNull(),
    /** Só dígitos (e "+" opcional no início), como nas consultoras. */
    telefone: text('telefone'),
    email: text('email'),
    tipoDePele: text('tipo_de_pele'),
    necessidades: text('necessidades')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    interesses: text('interesses')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** Como falar com a cliente no atendimento. Não autoriza ofertas: isso é o consentimento. */
    canalPreferido: text('canal_preferido'),
    /** Confirmação de 18 anos ou mais: quando e quem confirmou (do token). Sem data de nascimento. */
    maioridadeConfirmadaEm: timestamp('maioridade_confirmada_em', comFuso).notNull(),
    maioridadeConfirmadaPor: uuid('maioridade_confirmada_por').notNull(),
    arquivadaEm: timestamp('arquivada_em', comFuso),
    criadoEm: timestamp('criado_em', comFuso).notNull().defaultNow(),
    atualizadoEm: timestamp('atualizado_em', comFuso).notNull().defaultNow(),
    criadoPor: uuid('criado_por'),
    atualizadoPor: uuid('atualizado_por'),
  },
  (t) => [
    // Alvo da FK composta do consentimento: o registro e a cliente são sempre da MESMA unidade.
    unique('cliente_unidade_id_id_un').on(t.unidadeId, t.id),
    index('cliente_nome_idx').on(t.unidadeId, t.nome),
    check('cliente_nome_tamanho', sql`char_length(${t.nome}) between 2 and 120`),
    check('cliente_telefone_formato', sql`${t.telefone} ~ '^\\+?[0-9]{10,15}$'`),
    check('cliente_email_tamanho', sql`char_length(${t.email}) <= 254`),
    check('cliente_tipo_de_pele_valido', sql`${t.tipoDePele} in (${listaSql(TIPOS_DE_PELE)})`),
    check('cliente_necessidades_validas', sql`${t.necessidades} <@ array[${listaSql(NECESSIDADES_DA_PELE)}]::text[]`),
    check('cliente_interesses_validos', sql`${t.interesses} <@ array[${listaSql(PRODUTOS_DE_INTERESSE)}]::text[]`),
    check(
      'cliente_opcoes_tamanho',
      sql`cardinality(${t.necessidades}) <= ${sql.raw(String(NECESSIDADES_DA_PELE.length))} and cardinality(${t.interesses}) <= ${sql.raw(String(PRODUTOS_DE_INTERESSE.length))}`,
    ),
    check('cliente_canal_preferido_valido', sql`${t.canalPreferido} in (${listaSql(CANAIS_DA_CLIENTE)})`),
    politicaDeIsolamentoPorUnidade('cliente'),
  ],
).enableRLS();

export const consentimentoDeOfertas = pgTable(
  'consentimento_de_ofertas',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    unidadeId: uuid('unidade_id').notNull(),
    clienteId: uuid('cliente_id').notNull(),
    /** true = concessão; false = revogação. */
    consente: boolean('consente').notNull(),
    /** Data informada: quando a cliente aceitou ou pediu para parar. */
    data: date('data').notNull(),
    canal: text('canal').notNull(),
    /** Texto final aceito, já com o nome. Só na concessão. */
    texto: text('texto'),
    /** Quando e por quem o registro foi feito (do token). Sem FK: a prova sobrevive à conta de quem registrou. */
    registradoEm: timestamp('registrado_em', comFuso).notNull().defaultNow(),
    registradoPor: uuid('registrado_por').notNull(),
    registradoPorNome: text('registrado_por_nome').notNull(),
  },
  (t) => [
    index('consentimento_de_ofertas_cliente_idx').on(t.unidadeId, t.clienteId, t.registradoEm),
    foreignKey({
      name: 'consentimento_de_ofertas_cliente_fk',
      columns: [t.unidadeId, t.clienteId],
      foreignColumns: [cliente.unidadeId, cliente.id],
    }).onDelete('restrict'),
    check('consentimento_de_ofertas_canal_valido', sql`${t.canal} in (${listaSql(CANAIS_DA_CLIENTE)})`),
    // A concessão guarda o texto aceito; a revogação não tem texto.
    check('consentimento_de_ofertas_texto_coerente', sql`${t.consente} = (${t.texto} is not null)`),
    check('consentimento_de_ofertas_texto_tamanho', sql`char_length(${t.texto}) <= 1000`),
    check(
      'consentimento_de_ofertas_data_valida',
      sql`${t.data} >= ${sql.raw(`'${PRIMEIRO_DIA_DO_CONSENTIMENTO}'`)}::date`,
    ),
    check('consentimento_de_ofertas_registrado_por_nome_tamanho', sql`char_length(${t.registradoPorNome}) <= 200`),
    politicaDeIsolamentoPorUnidade('consentimento_de_ofertas'),
  ],
).enableRLS();

export const configuracaoDeClientes = pgTable(
  'configuracao_de_clientes',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    unidadeId: uuid('unidade_id').notNull(),
    /** Nome que entra no texto do consentimento de ofertas. */
    nomeDaConsultora: text('nome_da_consultora').notNull(),
    atualizadoEm: timestamp('atualizado_em', comFuso).notNull().defaultNow(),
    atualizadoPor: uuid('atualizado_por'),
  },
  (t) => [
    unique('configuracao_de_clientes_unidade_un').on(t.unidadeId),
    check(
      'configuracao_de_clientes_nome_tamanho',
      sql`char_length(${t.nomeDaConsultora}) between 2 and ${sql.raw(String(TAMANHO_MAXIMO_DO_NOME_DA_CONSULTORA))}`,
    ),
    politicaDeIsolamentoPorUnidade('configuracao_de_clientes'),
  ],
).enableRLS();
