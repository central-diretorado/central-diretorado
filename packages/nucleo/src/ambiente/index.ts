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

/**
 * BANCO_TEMPO_PARA_CONECTAR_MS: quanto o pool espera para abrir uma conexão. Padrão 5 s (o valor fixo de antes). Os
 * testes ponta a ponta usam mais: o Docker sob carga demora a aceitar conexões novas, e o teste falhava com 503.
 */
export const tempoParaConectarAoBanco = z.coerce.number().int().min(1_000).max(60_000).default(5_000);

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

/**
 * Registro imutável (ADR 0032): bucket S3 com Object Lock. A credencial é a da APLICAÇÃO, que grava, lê e lista, mas
 * não apaga nem muda a retenção; o bucket é criado antes, com a credencial de administração (docs/guias/deploy.md).
 */
export const camposDoRegistroImutavel = {
  /** Endereço do S3, sem o bucket: https://s3.<região>.amazonaws.com, ou o MinIO local (http://localhost:9000). */
  REGISTRO_ENDERECO: urlHttp,
  REGISTRO_BUCKET: z.string().regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/, 'deve ser um nome de bucket S3 válido.'),
  REGISTRO_REGIAO: z.string().min(1).default('us-east-1'),
  /** 'caminho' (endereço/bucket/chave) no MinIO; 'subdominio' (bucket.endereço/chave) na AWS. */
  REGISTRO_ESTILO: z.enum(['caminho', 'subdominio']).default('caminho'),
  REGISTRO_CHAVE: z.string().min(3),
  REGISTRO_SEGREDO: segredo(8),
};
