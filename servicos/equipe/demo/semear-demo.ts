/**
 * Seed da DEMONSTRAÇÃO na equipe (docs/guias/demonstracao.md): consultoras e potenciais INVENTADOS. Só existe na
 * imagem do alvo "demo" (servicos/Dockerfile); a de produção não leva este código.
 *
 *   node dist-demo/demo/semear-demo.js   (no container, com AMBIENTE=demo e DEMO_UNIDADE_ID/USUARIO_ID/USUARIO_NOME)
 *
 * Usa os próprios serviços de domínio (validação, RLS, histórico e outbox), então os eventos chegam aos outros
 * serviços como no uso normal. Idempotente: procura cada registro pelo nome antes de criar.
 *
 * Os nomes são claramente inventados (sobrenomes "Exemplo", "Fictícia", "Demonstração", "Teste"), os e-mails usam o
 * domínio reservado example.com e os telefones seguem o padrão (11) 90000-00xx.
 */
import { NestFactory } from '@nestjs/core';
import {
  criarConsultoraSchema,
  criarPotencialSchema,
  listarConsultorasQuerySchema,
  listarPotenciaisQuerySchema,
  registrarContatoSchema,
  z,
  type CriarConsultora,
  type CriarPotencial,
  type RegistrarContato,
} from '@central/contratos';
import type { ContextoDaUnidade } from '@central/nucleo/banco';
import { lerAmbiente } from '../src/ambiente.js';
import { AppModule } from '../src/app.module.js';
import { ConsultorasService } from '../src/consultoras/consultoras.service.js';
import { PotenciaisService } from '../src/potenciais/potenciais.service.js';

const variaveisSchema = z.object({
  AMBIENTE: z.literal('demo', { error: 'O seed de demonstração só roda com AMBIENTE=demo.' }),
  DEMO_UNIDADE_ID: z.uuid('Informe DEMO_UNIDADE_ID (saída do seed da identidade).'),
  DEMO_USUARIO_ID: z.uuid('Informe DEMO_USUARIO_ID (saída do seed da identidade).'),
  DEMO_USUARIO_NOME: z.string().trim().min(2),
});

/**
 * Dia relativo a hoje (AAAA-MM-DD) no fuso de São Paulo, o mesmo dos serviços: em UTC, à noite já seria "amanhã" e a
 * data cairia no futuro. Relativo a hoje para os dados parecerem atuais em qualquer data da apresentação.
 */
function dia(deslocamentoEmDias: number): string {
  return new Date(Date.now() + deslocamentoEmDias * 86_400_000).toLocaleDateString('en-CA', {
    timeZone: 'America/Sao_Paulo',
  });
}

function telefone(numero: number): string {
  return `(11) 90000-${String(numero).padStart(4, '0')}`;
}

function email(nome: string): string {
  return `${nome.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, '.')}@example.com`;
}

/** Consultoras: [nome, código MK, status oficial (null = a confirmar), início (dias atrás), iniciadora]. */
const CONSULTORAS: [string, string, string | null, number, string | null][] = [
  ['Aurora Exemplo', 'DEMO01', 'A3', 1100, null],
  ['Bianca Fictícia', 'DEMO02', 'A3', 800, 'Aurora Exemplo'],
  ['Celina Demonstração', 'DEMO03', 'A2', 620, 'Aurora Exemplo'],
  ['Dalva Exemplo', 'DEMO04', 'A1', 300, 'Bianca Fictícia'],
  ['Estela Fictícia', 'DEMO05', 'A1', 200, 'Bianca Fictícia'],
  ['Flora Teste', 'DEMO06', 'P1', 410, 'Celina Demonstração'],
  ['Gilda Exemplo', 'DEMO07', 'P2', 520, 'Aurora Exemplo'],
  ['Helena Fictícia', 'DEMO08', 'P3', 700, 'Dalva Exemplo'],
  ['Íris Demonstração', 'DEMO09', 'T', 90, 'Estela Fictícia'],
  ['Jade Exemplo', 'DEMO10', 'N', 900, 'Aurora Exemplo'],
  ['Lara Fictícia', 'DEMO11', 'A2', 150, 'Celina Demonstração'],
  ['Mirela Teste', 'DEMO12', null, 20, 'Bianca Fictícia'],
];

type Etapa = NonNullable<CriarPotencial['etapa']>;

/** Potenciais: [nome, etapa, iniciadora, próximo contato (dias a partir de hoje; negativo = atrasado), contatos]. */
const POTENCIAIS: [string, Etapa, string, number, RegistrarContato[]][] = [
  ['Nádia Exemplo', 'novo_contato', 'Bianca Fictícia', 2, []],
  [
    'Olga Fictícia',
    'abordado',
    'Aurora Exemplo',
    -3,
    [{ ocorridoEm: dia(-10), canal: 'whatsapp', resposta: 'Pediu para falar depois do trabalho.', interesse: 'medio' }],
  ],
  [
    'Paula Demonstração',
    'interessado',
    'Celina Demonstração',
    1,
    [
      {
        ocorridoEm: dia(-14),
        canal: 'presencial',
        resposta: 'Gostou da apresentação dos produtos.',
        interesse: 'alto',
      },
      { ocorridoEm: dia(-4), canal: 'whatsapp', resposta: 'Quer entender a renda extra.', interesse: 'alto' },
    ],
  ],
  [
    'Quitéria Teste',
    'apresentacao',
    'Dalva Exemplo',
    5,
    [{ ocorridoEm: dia(-6), canal: 'telefone', resposta: 'Marcou a apresentação da carreira.', interesse: 'alto' }],
  ],
  [
    'Rosana Exemplo',
    'follow_up',
    'Aurora Exemplo',
    -1,
    [{ ocorridoEm: dia(-20), canal: 'redes_sociais', resposta: 'Vai conversar com a família.', interesse: 'medio' }],
  ],
  ['Sílvia Fictícia', 'novo_contato', 'Estela Fictícia', 7, []],
  [
    'Tânia Demonstração',
    'abordado',
    'Bianca Fictícia',
    3,
    [{ ocorridoEm: dia(-2), canal: 'email', resposta: 'Pediu o material por escrito.', interesse: 'baixo' }],
  ],
  [
    'Úrsula Teste',
    'interessado',
    'Lara Fictícia',
    -5,
    [{ ocorridoEm: dia(-12), canal: 'whatsapp', resposta: 'Quer começar no mês que vem.', interesse: 'alto' }],
  ],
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
    const consultoras = app.get(ConsultorasService);
    const potenciais = app.get(PotenciaisService);

    const existentes = await consultoras.listar(
      contexto,
      listarConsultorasQuerySchema.parse({ tamanhoPagina: 100, situacao: 'todas' }),
    );
    const idPorNome = new Map(existentes.itens.map((consultora) => [consultora.nome, consultora.id]));
    let criadas = 0;
    // Em ordem: a iniciadora sempre vem antes de quem ela iniciou.
    for (const [nome, codigoMk, statusOficial, diasDeCasa, iniciadora] of CONSULTORAS) {
      if (idPorNome.has(nome)) continue;
      const dados: CriarConsultora = {
        nome,
        codigoMk,
        statusOficial,
        telefone: telefone(idPorNome.size + 1),
        email: email(nome),
        dataInicio: dia(-diasDeCasa),
        iniciadoraId: iniciadora ? (idPorNome.get(iniciadora) ?? null) : null,
        observacoes: 'Cadastro fictício da demonstração.',
      };
      const criada = await consultoras.criar(contexto, criarConsultoraSchema.parse(dados));
      idPorNome.set(nome, criada.id);
      criadas += 1;
    }

    const potenciaisExistentes = await potenciais.listar(
      contexto,
      listarPotenciaisQuerySchema.parse({ tamanhoPagina: 100 }),
    );
    const nomesDePotenciais = new Set(potenciaisExistentes.itens.map((potencial) => potencial.nome));
    let potenciaisCriados = 0;
    for (const [indice, [nome, etapa, iniciadora, proximoContato, contatos]] of POTENCIAIS.entries()) {
      if (nomesDePotenciais.has(nome)) continue;
      const dados: CriarPotencial = {
        nome,
        etapa,
        telefone: telefone(100 + indice),
        email: email(nome),
        iniciadoraId: idPorNome.get(iniciadora) ?? null,
        proximaAcao: 'Retomar a conversa',
        proximoContatoEm: dia(proximoContato),
        maioridadeConfirmada: true,
      };
      const criado = await potenciais.criar(contexto, criarPotencialSchema.parse(dados));
      for (const contato of contatos) {
        await potenciais.registrarContato(contexto, criado.id, registrarContatoSchema.parse(contato));
      }
      potenciaisCriados += 1;
    }

    console.log(`Equipe: ${criadas} consultoras e ${potenciaisCriados} potenciais criados (os demais já existiam).`);
  } finally {
    await app.close();
  }
}

if (process.argv[1] && import.meta.filename === process.argv[1]) {
  executar().catch((erro: unknown) => {
    console.error('Falha no seed da equipe:', erro instanceof Error ? erro.message : erro);
    process.exit(1);
  });
}
