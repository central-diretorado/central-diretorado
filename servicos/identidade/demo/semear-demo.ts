/**
 * Seed da DEMONSTRAÇÃO na identidade (docs/guias/demonstracao.md): a unidade fictícia e as contas de acesso, com o
 * papel diretora. Só existe na imagem do alvo "demo" (servicos/Dockerfile); a de produção não leva este código.
 *
 *   node dist-demo/demo/semear-demo.js        (no container, com AMBIENTE=demo e as variáveis DEMO_CONTA_*)
 *
 * Cada conta nasce com uma senha aleatória que NINGUÉM conhece, como no scripts/criar-unidade.ts. Só a primeira (a de
 * quem sobe o ambiente) recebe aqui um link de uso único (1 hora) para definir a senha, para testar logo. O link da
 * segunda (o diretor) é gerado com o infra/demo/link.sh na hora em que ele for usar: gerado agora, venceria antes.
 * Os e-mails das contas vêm do .env do servidor, nunca do repositório.
 *
 * Idempotente: acha a unidade pelo slug e as contas pelo e-mail; só cria o que falta. Rodar de novo só gera um link
 * novo para a primeira conta. Imprime DEMO_UNIDADE_ID, DEMO_USUARIO_ID e DEMO_USUARIO_NOME, que os seeds dos outros
 * serviços usam.
 */
import { randomBytes } from 'node:crypto';
import { z } from '@central/contratos';
import { PAPEL_CRIADOR } from '@central/contratos/permissoes';
import { and, eq } from 'drizzle-orm';
import { type BancoDrizzle, criarDrizzle, criarPool } from '@central/nucleo/banco';
import { member, organization, user } from '../src/acesso/acesso.schema.js';
import { criarAuth } from '../src/acesso/auth.js';
import { lerAmbiente, type Ambiente } from '../src/ambiente.js';
import * as esquema from '../src/banco/esquema.js';

export const UNIDADE_DA_DEMONSTRACAO = { nome: 'Unidade Fictícia da Demonstração', slug: 'unidade-ficticia-demo' };

const contaSchema = z.object({
  email: z.email('E-mail da conta inválido.').transform((valor) => valor.toLowerCase()),
  nome: z.string().trim().min(2, 'Informe o nome da conta.').max(120),
});

const variaveisSchema = z.object({
  AMBIENTE: z.literal('demo', { error: 'O seed de demonstração só roda com AMBIENTE=demo.' }),
  DEMO_CONTA_1_EMAIL: z.string(),
  DEMO_CONTA_1_NOME: z.string(),
  DEMO_CONTA_2_EMAIL: z.string().optional(),
  DEMO_CONTA_2_NOME: z.string().optional(),
});

export interface ContaDaDemonstracao {
  email: string;
  nome: string;
}

export interface ResultadoDoSeed {
  unidadeId: string;
  contas: (ContaDaDemonstracao & { usuarioId: string })[];
  /** Link de uso único para a primeira conta definir a senha. */
  linkDaPrimeiraConta: string;
}

export function lerContas(variaveis: NodeJS.ProcessEnv): ContaDaDemonstracao[] {
  const lidas = variaveisSchema.parse(variaveis);
  const contas = [contaSchema.parse({ email: lidas.DEMO_CONTA_1_EMAIL, nome: lidas.DEMO_CONTA_1_NOME })];
  if (lidas.DEMO_CONTA_2_EMAIL) {
    contas.push(contaSchema.parse({ email: lidas.DEMO_CONTA_2_EMAIL, nome: lidas.DEMO_CONTA_2_NOME }));
  }
  return contas;
}

export async function semearIdentidade(
  ambiente: Ambiente,
  db: BancoDrizzle,
  contas: ContaDaDemonstracao[],
): Promise<ResultadoDoSeed> {
  let link: string | undefined;
  const auth = criarAuth({
    ambiente,
    db,
    esquema,
    // Captura o e-mail de definição de senha para imprimir o link: a demonstração não tem provedor de e-mail.
    email: {
      ativo: true,
      async enviar(mensagem) {
        link = mensagem.texto.match(/https?:\/\/\S+/)?.[0];
      },
    },
    logger: console,
    // Senha aleatória descartável: não há por que consultar serviço externo.
    verificarSenhasVazadas: false,
  });

  const usuarios: string[] = [];
  for (const conta of contas) {
    let [existente] = await db.select({ id: user.id }).from(user).where(eq(user.email, conta.email)).limit(1);
    if (!existente) {
      const criada = await auth.api.signUpEmail({
        body: { name: conta.nome, email: conta.email, password: randomBytes(32).toString('base64url') },
      });
      await db.update(user).set({ emailVerified: true }).where(eq(user.id, criada.user.id));
      existente = { id: criada.user.id };
    }
    usuarios.push(existente.id);
  }

  let [unidade] = await db
    .select({ id: organization.id })
    .from(organization)
    .where(eq(organization.slug, UNIDADE_DA_DEMONSTRACAO.slug))
    .limit(1);
  if (!unidade) {
    // A primeira conta cria a unidade e entra nela com o papel de quem cria (diretora).
    const criada = await auth.api.createOrganization({
      body: { name: UNIDADE_DA_DEMONSTRACAO.nome, slug: UNIDADE_DA_DEMONSTRACAO.slug, userId: usuarios[0]! },
    });
    if (!criada) throw new Error('A unidade da demonstração não foi criada.');
    unidade = { id: criada.id };
  }

  for (const usuarioId of usuarios) {
    const [vinculo] = await db
      .select({ id: member.id })
      .from(member)
      .where(and(eq(member.organizationId, unidade.id), eq(member.userId, usuarioId)))
      .limit(1);
    if (!vinculo) {
      await auth.api.addMember({ body: { userId: usuarioId, organizationId: unidade.id, role: PAPEL_CRIADOR } });
    }
  }

  link = undefined;
  await auth.api.requestPasswordReset({
    body: { email: contas[0]!.email, redirectTo: new URL('/definir-senha', ambiente.WEB_URL).toString() },
  });
  if (!link) throw new Error('O link para definir a senha não foi gerado.');
  return {
    unidadeId: unidade.id,
    contas: contas.map((conta, indice) => ({ ...conta, usuarioId: usuarios[indice]! })),
    linkDaPrimeiraConta: link,
  };
}

async function executar(): Promise<void> {
  const contas = lerContas(process.env);
  const ambiente = lerAmbiente();
  const pool = criarPool({ url: ambiente.BANCO_URL, maximo: 1, nomeDaAplicacao: 'identidade-seed-demo' });
  try {
    const resultado = await semearIdentidade(ambiente, criarDrizzle(pool, esquema), contas);
    const [primeira] = resultado.contas;
    // Linhas lidas pelo infra/demo/subir-local.sh para chamar os seeds dos outros serviços.
    console.log(`DEMO_UNIDADE_ID=${resultado.unidadeId}`);
    console.log(`DEMO_USUARIO_ID=${primeira!.usuarioId}`);
    console.log(`DEMO_USUARIO_NOME=${primeira!.nome}`);
    console.log(
      `\nLink para ${primeira!.email} definir a senha (uso único, vale 1 hora):\n  ${resultado.linkDaPrimeiraConta}`,
    );
    for (const conta of resultado.contas.slice(1)) {
      console.log(`\nConta ${conta.email} pronta, sem link: gere com o infra/demo/link.sh na hora em que for usar.`);
    }
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && import.meta.filename === process.argv[1]) {
  executar().catch((erro: unknown) => {
    console.error('Falha no seed da identidade:', erro instanceof Error ? erro.message : erro);
    process.exit(1);
  });
}
