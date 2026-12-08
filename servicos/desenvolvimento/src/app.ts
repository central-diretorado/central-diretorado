/**
 * Monta o serviço de desenvolvimento. Usado pelo main.ts e pelos testes (que exercitam a MESMA configuração).
 */
import type { LoggerService } from '@nestjs/common';
import { criarAplicacaoHttp } from '@central/nucleo/http';
import { criarLogger } from '@central/nucleo/logs';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { Ambiente } from './ambiente.js';
import { AppModule, type OpcoesDoAppModule } from './app.module.js';

export { lerAmbiente, type Ambiente } from './ambiente.js';

export function criarApp(
  ambiente: Ambiente,
  opcoes: OpcoesDoAppModule & { logger?: LoggerService } = {},
): Promise<NestFastifyApplication> {
  return criarAplicacaoHttp(AppModule.registrar(ambiente, opcoes), {
    proxiesConfiaveis: [],
    origensConfiaveis: ambiente.ORIGENS_CONFIAVEIS,
    emProducao: ambiente.NODE_ENV === 'production',
    aceitarIdDeRequisicaoRecebido: true,
    logger:
      opcoes.logger ??
      criarLogger({ servico: 'desenvolvimento', nivel: ambiente.LOG_NIVEL, json: ambiente.NODE_ENV === 'production' }),
  });
}
