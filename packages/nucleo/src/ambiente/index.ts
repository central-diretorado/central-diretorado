/**
 * Peças comuns para validar variáveis de ambiente nos serviços.
 *
 * Cada serviço declara o SEU esquema (o que ele precisa) e valida tudo na partida: configuração
 * errada vira erro imediato e legível, nunca falha silenciosa em produção. A mensagem lista TODAS
 * as variáveis com problema e nunca ecoa os valores (para não vazar segredos em log).
 */
import { z } from '@central/contratos';

export const listaSeparadaPorVirgula = z.string().transform((texto) =>
  texto
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0),
);

/** Variáveis que todo serviço tem. */
export const camposComuns = {
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  /** 0.0.0.0 é necessário dentro de container; o Fastify escuta só em localhost por padrão. */
  HOST: z.string().min(1).default('0.0.0.0'),
  LOG_NIVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
};

export const porta = (padrao: number) => z.coerce.number().int().min(1).max(65_535).default(padrao);

export const urlDoBanco = z.url({ protocol: /^postgres(ql)?$/, error: 'deve ser uma URL postgres://...' });

export const urlHttp = z.url({ protocol: /^https?$/, error: 'deve ser uma URL http(s)://...' });

/** Segredo aleatório. Gere com: node -e "console.log(require('crypto').randomBytes(48).toString('base64'))" */
export const segredo = (minimo = 32) => z.string().min(minimo, `precisa ter pelo menos ${minimo} caracteres.`);

export function validarAmbiente<T extends z.ZodType>(
  servico: string,
  esquema: T,
  variaveis: Record<string, string | undefined> = process.env,
): z.output<T> {
  const resultado = esquema.safeParse(variaveis);
  if (resultado.success) return resultado.data;
  const problemas = resultado.error.issues
    .map((problema) => `  - ${problema.path.join('.') || '(geral)'}: ${problema.message}`)
    .join('\n');
  throw new Error(`Configuração inválida do serviço "${servico}". Corrija as variáveis de ambiente:\n${problemas}`);
}

/** Atalho para regras que só valem em produção (ex.: exigir https). */
export function exigirEmProducao(
  ctx: z.RefinementCtx,
  emProducao: boolean,
  condicao: boolean,
  variavel: string,
  mensagem: string,
): void {
  if (emProducao && !condicao) ctx.addIssue({ code: 'custom', path: [variavel], message: mensagem });
}
