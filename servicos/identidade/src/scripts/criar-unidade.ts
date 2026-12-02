/**
 * Cria uma UNIDADE e a conta da DIRETORA (dona da unidade). É a única forma de criar unidades:
 * o autoatendimento está desligado na API.
 *
 * Uso (depois de `npm run build -w @central/identidade`):
 *   npm run cli:criar-unidade -w @central/identidade -- --unidade "Unidade DEQ" --email diretora@exemplo.com --nome "Nome da Diretora"
 *
 * O que faz:
 *   1. cria a conta da diretora (se ainda não existir) com uma senha aleatória que NINGUÉM conhece;
 *   2. cria a unidade com ela como "diretora";
 *   3. gera um link de uso único para ela DEFINIR A PRÓPRIA SENHA (vale 1 hora) e o imprime no terminal.
 *
 * Por que assim: nenhuma senha passa pela linha de comando, pelo histórico do terminal ou por logs.
 * O link impresso é secreto: envie direto para a diretora (não cole em grupos). Se expirar, rode de novo
 * com --somente-link. Guia: docs/guias/primeiro-acesso.md.
 */
import { randomBytes } from 'node:crypto';
import { parseArgs } from 'node:util';
import { z } from '@central/contratos';
import { eq } from 'drizzle-orm';
import { type BancoDrizzle, criarDrizzle, criarPool } from '@central/nucleo/banco';
import { user } from '../acesso/acesso.schema.js';
import { criarAuth } from '../acesso/auth.js';
import { lerAmbiente, type Ambiente } from '../ambiente.js';
import * as esquema from '../banco/esquema.js';

const parametrosSchema = z.object({
  unidade: z.string().trim().min(2, 'Informe --unidade (nome da unidade).').max(120).optional(),
  email: z.email('Informe --email válido.').transform((valor) => valor.toLowerCase()),
  nome: z.string().trim().min(2, 'Informe --nome (nome da diretora).').max(120).optional(),
  slug: z
    .string()
    .regex(/^[a-z0-9-]{3,60}$/, '--slug: use letras minúsculas, números e hífen.')
    .optional(),
  'somente-link': z.boolean().optional(),
});

export interface ResultadoDaCriacao {
  unidadeId?: string;
  usuarioId: string;
  linkParaDefinirSenha: string;
}

export function gerarSlug(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

/** Lógica do script, separada da linha de comando para poder ser testada. */
export async function criarUnidadeComDiretora(
  ambiente: Ambiente,
  db: BancoDrizzle,
  parametros: z.output<typeof parametrosSchema>,
): Promise<ResultadoDaCriacao> {
  let link: string | undefined;
  const auth = criarAuth({
    ambiente,
    db,
    esquema,
    // Captura o e-mail de definição de senha para IMPRIMIR o link (o script não depende de provedor de e-mail).
    email: {
      ativo: true,
      async enviar(mensagem) {
        link = mensagem.texto.match(/https?:\/\/\S+/)?.[0];
      },
    },
    logger: console,
    // O script cria uma senha aleatória descartável: não há por que consultar serviço externo.
    verificarSenhasVazadas: false,
  });

  let [conta] = await db.select({ id: user.id }).from(user).where(eq(user.email, parametros.email)).limit(1);
  if (!conta) {
    if (parametros['somente-link']) throw new Error('Não existe conta com este e-mail.');
    if (!parametros.nome) throw new Error('Informe --nome para criar a conta da diretora.');
    const criada = await auth.api.signUpEmail({
      body: { name: parametros.nome, email: parametros.email, password: randomBytes(32).toString('base64url') },
    });
    await db.update(user).set({ emailVerified: true }).where(eq(user.id, criada.user.id));
    conta = { id: criada.user.id };
  }

  let unidadeId: string | undefined;
  if (!parametros['somente-link']) {
    if (!parametros.unidade) throw new Error('Informe --unidade.');
    const unidade = await auth.api.createOrganization({
      body: {
        name: parametros.unidade,
        slug: parametros.slug ?? gerarSlug(parametros.unidade),
        userId: conta.id,
      },
    });
    unidadeId = unidade?.id;
  }

  await auth.api.requestPasswordReset({
    body: { email: parametros.email, redirectTo: new URL('/definir-senha', ambiente.WEB_URL).toString() },
  });
  if (!link) throw new Error('O link para definir a senha não foi gerado.');
  return { ...(unidadeId ? { unidadeId } : {}), usuarioId: conta.id, linkParaDefinirSenha: link };
}

async function executar(): Promise<void> {
  const { values } = parseArgs({
    options: {
      unidade: { type: 'string' },
      email: { type: 'string' },
      nome: { type: 'string' },
      slug: { type: 'string' },
      'somente-link': { type: 'boolean' },
    },
    strict: true,
  });
  const parametros = parametrosSchema.safeParse(values);
  if (!parametros.success) {
    console.error(parametros.error.issues.map((problema) => `- ${problema.message}`).join('\n'));
    process.exit(1);
  }
  const ambiente = lerAmbiente();
  const pool = criarPool({ url: ambiente.BANCO_URL, maximo: 1, nomeDaAplicacao: 'identidade-cli' });
  try {
    const resultado = await criarUnidadeComDiretora(ambiente, criarDrizzle(pool, esquema), parametros.data);
    if (resultado.unidadeId) console.log(`Unidade criada (id ${resultado.unidadeId}).`);
    console.log(
      `\nEnvie este link para ${parametros.data.email} definir a senha (uso único, vale 1 hora):\n\n  ${resultado.linkParaDefinirSenha}\n`,
    );
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && import.meta.filename === process.argv[1]) {
  executar().catch((erro: unknown) => {
    console.error('Falha:', erro instanceof Error ? erro.message : erro);
    process.exit(1);
  });
}
