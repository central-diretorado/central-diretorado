/**
 * Restauração de backup da IDENTIDADE (ADR 0032, "Backups"; docs/guias/deploy.md, "Backup e restauração").
 * Uso: npm run manutencao:restaurar -w @central/identidade -- --desde <data e hora do backup, ISO 8601>
 * (lê BANCO_URL e REGISTRO_*, as mesmas da aplicação: faz o que o registro do pedido faz)
 *
 * Rode depois de restaurar o banco de qualquer serviço e antes de devolvê-lo ao gateway: refaz as eliminações dos
 * pedidos atendidos a partir da data do backup (`restaurarPedidosAtendidos`). Os eventos saem pela caixa de saída: a
 * identidade precisa estar no ar (mesmo fora do gateway) para o relay publicá-los. Termina com código 1 se a
 * configuração for insegura ou se algum pedido falhar.
 */
import { z } from '@central/contratos';
import { camposDoRegistroImutavel, urlDoBanco } from '@central/nucleo/ambiente';
import { Banco, criarDrizzle, criarPool, verificarSegurancaDoBanco } from '@central/nucleo/banco';
import { descreverErroParaLog } from '@central/nucleo/erros';
import { RegistroImutavelS3 } from '@central/nucleo/registro-imutavel';
import { fromDrizzle, PostgresOutboxStore } from '@nestjs/outbox/postgres';
import * as esquema from '../banco/esquema.js';
import { restaurarPedidosAtendidos } from '../titulares/restauracao.js';
import { TitularesRepository } from '../titulares/titulares.repository.js';

const ambienteDaRestauracao = z.object({ BANCO_URL: urlDoBanco, ...camposDoRegistroImutavel });

/** A data do backup, em `--desde <ISO 8601>`: não pode faltar nem estar no futuro. */
export function lerDesde(argumentos: readonly string[], agora = new Date()): Date | undefined {
  const indice = argumentos.indexOf('--desde');
  const valor = indice >= 0 ? argumentos[indice + 1] : undefined;
  if (!valor || !z.iso.datetime({ offset: true }).safeParse(valor).success) return undefined;
  const desde = new Date(valor);
  return desde > agora ? undefined : desde;
}

async function principal(): Promise<void> {
  const desde = lerDesde(process.argv.slice(2));
  if (!desde) {
    console.error('Informe a data do backup: --desde 2026-12-01T03:00:00Z (ISO 8601, com fuso, e não no futuro).');
    process.exit(1);
  }
  const ambiente = ambienteDaRestauracao.safeParse(process.env);
  if (!ambiente.success) {
    // Só os nomes das variáveis com problema: o valor (URL com senha, segredo) nunca vai para o log.
    const variaveis = [...new Set(ambiente.error.issues.map((problema) => String(problema.path[0])))];
    console.error(`Configuração inválida: ${variaveis.join(', ')}. Ver docs/guias/configuracao.md.`);
    process.exit(1);
  }
  const valores = ambiente.data;
  const pool = criarPool({ url: valores.BANCO_URL, maximo: 1, nomeDaAplicacao: 'identidade-restauracao' });
  try {
    await verificarSegurancaDoBanco(pool);
    const registro = new RegistroImutavelS3({
      endereco: valores.REGISTRO_ENDERECO,
      bucket: valores.REGISTRO_BUCKET,
      regiao: valores.REGISTRO_REGIAO,
      estilo: valores.REGISTRO_ESTILO,
      credenciais: { chave: valores.REGISTRO_CHAVE, segredo: valores.REGISTRO_SEGREDO },
    });
    await registro.verificarBloqueio();
    const drizzle = criarDrizzle(pool, esquema);
    const banco = new Banco(drizzle);
    const resumo = await restaurarPedidosAtendidos({
      banco,
      titulares: new TitularesRepository(banco),
      caixaDeSaida: new PostgresOutboxStore({ executor: fromDrizzle(drizzle), migrate: false }),
      registro,
      desde,
    });
    if (resumo.falhas > 0) process.exitCode = 1;
  } catch (erro) {
    const descricao = descreverErroParaLog(erro);
    delete descricao['pilha'];
    console.error('Falha na restauração:', descricao);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && import.meta.filename === process.argv[1]) await principal();
