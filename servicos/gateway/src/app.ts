/**
 * Monta o gateway. Usado pelo main.ts e pelos testes (que exercitam a MESMA configuração).
 */
import type { LoggerService } from '@nestjs/common';
import { criarAplicacaoHttp } from '@central/nucleo/http';
import { criarLogger } from '@central/nucleo/logs';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { Ambiente } from './ambiente.js';
import { AppModule } from './app.module.js';

export { lerAmbiente, type Ambiente } from './ambiente.js';

export function criarApp(ambiente: Ambiente, opcoes: { logger?: LoggerService } = {}): Promise<NestFastifyApplication> {
  return criarAplicacaoHttp(AppModule.registrar(ambiente), {
    proxiesConfiaveis: ambiente.PROXIES_CONFIAVEIS,
    origensConfiaveis: ambiente.ORIGENS_CONFIAVEIS,
    emProducao: ambiente.NODE_ENV === 'production',
    // O gateway é a borda: NUNCA aceita x-request-id vindo do cliente.
    aceitarIdDeRequisicaoRecebido: false,
    logger:
      opcoes.logger ??
      criarLogger({ servico: 'gateway', nivel: ambiente.LOG_NIVEL, json: ambiente.NODE_ENV === 'production' }),
  });
}
