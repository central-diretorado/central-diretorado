/**
 * Apoio do teste de ponta a ponta da eliminação a pedido da titular (ADR 0032): roda a manutenção de cada serviço como
 * a plataforma agendaria (papel `<serviço>_manutencao` e usuário S3 da manutenção) e varre os quatro bancos atrás do
 * que não pode sobrar.
 */
import * as esquemaDoDesenvolvimento from '@central/desenvolvimento/banco/esquema';
import { tarefasDaManutencao as tarefasDoDesenvolvimento } from '@central/desenvolvimento/manutencao/reter';
import * as esquemaDaEquipe from '@central/equipe/banco/esquema';
import { tarefasDaManutencao as tarefasDaEquipe } from '@central/equipe/manutencao/reter';
import * as esquemaDaExecucao from '@central/execucao/banco/esquema';
import { tarefasDaManutencao as tarefasDaExecucao } from '@central/execucao/manutencao/reter';
import { type OpcoesDaManutencao, type ResumoDaManutencao, rodarManutencao } from '@central/nucleo/banco';
import { RegistroImutavelS3 } from '@central/nucleo/registro-imutavel';
import pg from 'pg';
import { inject } from 'vitest';
import { BUCKET_DO_REGISTRO, MANUTENCAO_NO_S3 } from '../../../servicos/identidade/test/servidor-s3.js';

const SERVICOS_DA_MANUTENCAO = {
  equipe: { esquema: esquemaDaEquipe, tarefas: tarefasDaEquipe, url: () => inject('equipeBancoUrlManutencao') },
  execucao: { esquema: esquemaDaExecucao, tarefas: tarefasDaExecucao, url: () => inject('execucaoBancoUrlManutencao') },
  desenvolvimento: {
    esquema: esquemaDoDesenvolvimento,
    tarefas: tarefasDoDesenvolvimento,
    url: () => inject('desenvolvimentoBancoUrlManutencao'),
  },
} satisfies Record<keyof typeof MANUTENCAO_NO_S3, Pick<OpcoesDaManutencao, 'esquema' | 'tarefas'> & { url(): string }>;

/** Uma rodada da manutenção dos três serviços com dado de titular, uma depois da outra. */
export async function rodarAsManutencoes(): Promise<ResumoDaManutencao[]> {
  const resumos: ResumoDaManutencao[] = [];
  for (const [servico, { esquema, tarefas, url }] of Object.entries(SERVICOS_DA_MANUTENCAO)) {
    const registro = new RegistroImutavelS3({
      endereco: inject('registroEndereco'),
      bucket: BUCKET_DO_REGISTRO,
      regiao: 'us-east-1',
      credenciais: MANUTENCAO_NO_S3[servico as keyof typeof MANUTENCAO_NO_S3],
    });
    resumos.push(
      await rodarManutencao({ url: url(), nomeDaAplicacao: `${servico}-manutencao-teste`, esquema, tarefas, registro }),
    );
  }
  return resumos;
}

/**
 * As tabelas, em qualquer schema dos quatro bancos, com alguma linha que contém uma das marcas (sem diferenciar
 * maiúsculas). Lê com o superusuário: o RLS forçado esconderia as linhas até do dono. A linha inteira vira texto, com
 * as colunas JSON (histórico, caixa de saída, mensagens mortas) dentro.
 */
export async function tabelasComAsMarcas(marcas: readonly string[]): Promise<string[]> {
  const padroes = marcas.map((marca) => `%${marca.toLowerCase()}%`);
  const achadas: string[] = [];
  for (const servico of ['identidade', 'equipe', 'execucao', 'desenvolvimento']) {
    const url = new URL(inject('bancoUrlSuperusuario'));
    url.pathname = `/central_${servico}`;
    const cliente = new pg.Client({ connectionString: url.toString() });
    await cliente.connect();
    try {
      const { rows: tabelas } = await cliente.query<{ esquema: string; tabela: string }>(
        `select table_schema as esquema, table_name as tabela from information_schema.tables
          where table_type = 'BASE TABLE' and table_schema not in ('pg_catalog', 'information_schema')
          order by 1, 2`,
      );
      for (const { esquema, tabela } of tabelas) {
        const nome = `${pg.escapeIdentifier(esquema)}.${pg.escapeIdentifier(tabela)}`;
        const { rows } = await cliente.query<{ n: number }>(
          `select count(*)::int as n from ${nome} as linha where lower(linha::text) like any($1)`,
          [padroes],
        );
        if ((rows[0]?.n ?? 0) > 0) achadas.push(`central_${servico}: ${esquema}.${tabela}`);
      }
    } finally {
      await cliente.end();
    }
  }
  return achadas;
}
