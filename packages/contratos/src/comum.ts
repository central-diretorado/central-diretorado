/**
 * Tipos e schemas transversais: formato de erro, paginação, identificadores e e-mail.
 * A configuração do Zod (português, sem compilação) fica em `zod.ts`.
 */
import { z } from './zod.js';

/** Identificadores gerados pelo banco (UUID). Validar o formato evita consultas inúteis e erros 500 do driver. */
export const idSchema = z.uuid({ error: 'Identificador inválido.' });

/**
 * Fuso horário usado para "hoje", "dia" e "mês" (contatos do dia, inícios do mês, retornos atrasados).
 * Por enquanto é o mesmo para todas as unidades; fuso por unidade está nas pendências
 * (docs/requisitos/pendencias.md). O banco usa o mesmo valor nas consultas.
 */
export const FUSO_HORARIO_DA_UNIDADE = 'America/Sao_Paulo';

/**
 * A data de hoje (AAAA-MM-DD) no fuso da unidade, independente do fuso do servidor ou do aparelho.
 * Alguns aparelhos (motor Hermes do React Native) não têm o Intl completo; nesse caso usa o UTC-3 de
 * São Paulo, que não tem horário de verão desde 2019. Se o fuso da unidade mudar, revise esta alternativa.
 */
export function hojeNoFuso(agora: Date = new Date()): string {
  try {
    const partes = new Intl.DateTimeFormat('en-CA', {
      timeZone: FUSO_HORARIO_DA_UNIDADE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(agora);
    const parte = (tipo: Intl.DateTimeFormatPartTypes) => partes.find((p) => p.type === tipo)?.value ?? '';
    const dia = `${parte('year')}-${parte('month')}-${parte('day')}`;
    if (/^\d{4}-\d{2}-\d{2}$/.test(dia)) return dia;
  } catch {
    // Motor sem suporte a fuso no Intl: segue para a alternativa abaixo.
  }
  return new Date(agora.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/**
 * Ajuda dos campos de texto livre sobre uma pessoa (observações, descrição, resposta, resultado e motivo), igual na web
 * e no app. O sistema não registra dados de saúde nem outros dados sensíveis (LGPD, art. 5º, II): ver
 * docs/seguranca/lgpd.md, "Dados sensíveis e menores". Campo novo desse tipo mostra este aviso e entra no inventário.
 */
export const AVISO_DE_DADOS_SENSIVEIS =
  'Não anote informações de saúde, como alergias, gestação, medicamentos ou condições de pele.';

/** E-mail com até 254 caracteres (limite prático de endereço). O mesmo vale no cadastro e nos convites. */
export const emailSchema = z.email('E-mail inválido.').max(254);

/**
 * Resposta de erro da API no formato "Problem Details" (RFC 9457), com campos próprios:
 * - `codigo`: identificador estável para o cliente decidir o que fazer (não dependa do texto);
 * - `requisicaoId`: informe ao suporte; com ele achamos a requisição nos logs;
 * - `erros`: detalhes por campo quando a validação falha.
 *
 * Nunca contém stack trace nem mensagens internas (ver docs/api/erros.md).
 */
export const problemaSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  detail: z.string().optional(),
  instance: z.string().optional(),
  codigo: z.string().optional(),
  requisicaoId: z.string().optional(),
  erros: z
    .array(
      z.object({
        campo: z.string(),
        mensagem: z.string(),
      }),
    )
    .optional(),
});
export type Problema = z.infer<typeof problemaSchema>;

/** Limite máximo de itens por página. Evita respostas gigantes (abuso/DoS) e consultas sem limite. */
export const TAMANHO_MAXIMO_DE_PAGINA = 100;

/**
 * Vários IDs na query string, separados por vírgula ("?ids=a,b,c"), até 100. Serve para buscar de uma vez os
 * registros que outra tela referencia só pelo ID (ex.: os vínculos das tarefas, que são da equipe: ADR 0021).
 */
export const idsQuerySchema = z
  .string()
  .transform((texto) => texto.split(','))
  .pipe(z.array(idSchema).min(1).max(TAMANHO_MAXIMO_DE_PAGINA, 'Informe no máximo 100 IDs.'));

export const paginacaoQuerySchema = z.object({
  pagina: z.coerce.number().int().min(1).max(100_000).default(1),
  tamanhoPagina: z.coerce.number().int().min(1).max(TAMANHO_MAXIMO_DE_PAGINA).default(20),
});

/** Sentido da ordenação, com o mesmo vocabulário da agenda (`ordem` dos compromissos). */
export const SENTIDOS_DE_ORDENACAO = ['crescente', 'decrescente'] as const;
export type SentidoDeOrdenacao = (typeof SENTIDOS_DE_ORDENACAO)[number];

/**
 * Ordenação de uma lista pelo cabeçalho (`?ordenarPor=nome&sentido=decrescente`). As colunas são uma lista fechada
 * por tela: nada que vem da URL vai direto para o ORDER BY. Sem `ordenarPor`, a lista fica na ordem de sempre e o
 * `sentido` não muda nada. Com ele, a ordem de sempre vira o desempate, para a página não repetir nem pular linhas.
 */
export function ordenacaoQuerySchema<const Colunas extends readonly [string, ...string[]]>(colunas: Colunas) {
  return z.object({
    ordenarPor: z.enum(colunas).optional(),
    sentido: z.enum(SENTIDOS_DE_ORDENACAO).default('crescente'),
  });
}

export function paginaSchema<T extends z.ZodType>(item: T) {
  return z.object({
    itens: z.array(item),
    total: z.number().int(),
    pagina: z.number().int(),
    tamanhoPagina: z.number().int(),
  });
}

export interface Pagina<T> {
  itens: T[];
  total: number;
  pagina: number;
  tamanhoPagina: number;
}
