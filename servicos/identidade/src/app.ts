/**
 * Monta o serviço de identidade. Usado pelo main.ts e pelos testes (que exercitam a MESMA configuração).
 */
import type { LoggerService } from '@nestjs/common';
import { criarAplicacaoHttp } from '@central/nucleo/http';
import { criarLogger } from '@central/nucleo/logs';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module.js';
import { type Ambiente, origensConfiaveis } from './ambiente.js';

export { lerAmbiente, type Ambiente } from './ambiente.js';

export function criarApp(ambiente: Ambiente, opcoes: { logger?: LoggerService } = {}): Promise<NestFastifyApplication> {
  return criarAplicacaoHttp(AppModule.registrar(ambiente), {
    // Só o gateway chama este serviço; ele não fica atrás de proxy próprio.
    proxiesConfiaveis: [],
    origensConfiaveis: origensConfiaveis(ambiente),
    emProducao: ambiente.NODE_ENV === 'production',
    aceitarIdDeRequisicaoRecebido: true,
    logger:
      opcoes.logger ??
      criarLogger({ servico: 'identidade', nivel: ambiente.LOG_NIVEL, json: ambiente.NODE_ENV === 'production' }),
  });
}
