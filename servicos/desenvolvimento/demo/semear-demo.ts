/**
 * Seed da DEMONSTRAÇÃO no desenvolvimento (docs/guias/demonstracao.md): metas da unidade e marcos INVENTADOS. Só
 * existe na imagem do alvo "demo" (servicos/Dockerfile); a de produção não leva este código.
 *
 *   node dist-demo/demo/semear-demo.js   (no container, com AMBIENTE=demo e DEMO_UNIDADE_ID/USUARIO_ID/USUARIO_NOME)
 *
 * Usa os próprios serviços de domínio. Idempotente: um mês que já tem metas gravadas não é mexido, e os marcos são
 * procurados pelo nome.
 */
import { NestFactory } from '@nestjs/core';
import {
  criarMarcoSchema,
  fecharMesSchema,
  gravarMesDeMetasSchema,
  listarMarcosQuerySchema,
  listarMesesDeMetasQuerySchema,
  somarMeses,
  z,
  type CriarMarco,
  type FecharMes,
  type GravarMesDeMetas,
} from '@central/contratos';
import type { ContextoDaUnidade } from '@central/nucleo/banco';
import { lerAmbiente } from '../src/ambiente.js';
import { AppModule } from '../src/app.module.js';
import { MetasService } from '../src/metas/metas.service.js';

const variaveisSchema = z.object({
  AMBIENTE: z.literal('demo', { error: 'O seed de demonstração só roda com AMBIENTE=demo.' }),
  DEMO_UNIDADE_ID: z.uuid('Informe DEMO_UNIDADE_ID (saída do seed da identidade).'),
  DEMO_USUARIO_ID: z.uuid('Informe DEMO_USUARIO_ID (saída do seed da identidade).'),
  DEMO_USUARIO_NOME: z.string().trim().min(2),
});

/** Dia relativo a hoje (AAAA-MM-DD) no fuso de São Paulo, o mesmo dos serviços. */
function dia(deslocamentoEmDias: number): string {
  return new Date(Date.now() + deslocamentoEmDias * 86_400_000).toLocaleDateString('en-CA', {
    timeZone: 'America/Sao_Paulo',
  });
}

/** Meses: [deslocamento a partir do mês atual, metas, fechamento (só nos meses passados)]. */
const MESES: [number, GravarMesDeMetas, FecharMes | null][] = [
  [-2, { metaPontos: 1200, metaInicios: 4, metaAtivas: 7, metaA3: 2 }, { inicios: 5, ativas: 7, a3: 2, pontos: 1310 }],
  [-1, { metaPontos: 1300, metaInicios: 4, metaAtivas: 8, metaA3: 3 }, { inicios: 3, ativas: 7, a3: 2, pontos: 1180 }],
  [0, { metaPontos: 1400, metaInicios: 5, metaAtivas: 8, metaA3: 3, pontos: 640, observacoes: 'Mês fictício.' }, null],
  [1, { metaPontos: 1500, metaInicios: 5, metaAtivas: 9, metaA3: 3 }, null],
];

const MARCOS: CriarMarco[] = [
  { nome: 'Unidade com 10 consultoras ativas', criterio: 'Dez consultoras A1 a A3 no mesmo mês.', dataAlvo: dia(120) },
  { nome: 'Primeiro mês acima de 1.300 pontos', dataAlvo: dia(-40), alcancadoEm: dia(-35) },
  { nome: 'Três A3 no trimestre', criterio: 'Exemplo de marco ainda não alcançado.', dataAlvo: dia(60) },
];

async function executar(): Promise<void> {
  const variaveis = variaveisSchema.parse(process.env);
  const contexto: ContextoDaUnidade = {
    unidadeId: variaveis.DEMO_UNIDADE_ID,
    usuarioId: variaveis.DEMO_USUARIO_ID,
    nome: variaveis.DEMO_USUARIO_NOME,
    papel: 'diretora',
  };
  const app = await NestFactory.createApplicationContext(AppModule.registrar(lerAmbiente()), {
    logger: ['error', 'warn'],
  });
  try {
    const metas = app.get(MetasService);
    const mesAtual = dia(0).slice(0, 7);

    const gravados = new Set(
      (
        await metas.historico(
          contexto,
          listarMesesDeMetasQuerySchema.parse({ de: somarMeses(mesAtual, -2), ate: somarMeses(mesAtual, 1) }),
        )
      ).map((mes) => mes.mes),
    );
    let mesesGravados = 0;
    for (const [deslocamento, dados, fechamento] of MESES) {
      const mes = somarMeses(mesAtual, deslocamento);
      if (gravados.has(mes)) continue;
      await metas.gravarMes(contexto, mes, gravarMesDeMetasSchema.parse(dados));
      if (fechamento) await metas.fecharMes(contexto, mes, fecharMesSchema.parse(fechamento));
      mesesGravados += 1;
    }

    const marcosExistentes = await metas.listarMarcos(contexto, listarMarcosQuerySchema.parse({ situacao: 'todos' }));
    const nomes = new Set(marcosExistentes.map((marco) => marco.nome));
    let marcosCriados = 0;
    for (const marco of MARCOS) {
      if (nomes.has(marco.nome)) continue;
      await metas.criarMarco(contexto, criarMarcoSchema.parse(marco));
      marcosCriados += 1;
    }

    console.log(`Desenvolvimento: ${mesesGravados} meses de metas e ${marcosCriados} marcos criados.`);
  } finally {
    await app.close();
  }
}

if (process.argv[1] && import.meta.filename === process.argv[1]) {
  executar().catch((erro: unknown) => {
    console.error('Falha no seed do desenvolvimento:', erro instanceof Error ? erro.message : erro);
    process.exit(1);
  });
}
