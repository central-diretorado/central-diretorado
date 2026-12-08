/**
 * GATEWAY: única porta pública da API. Concentra as proteções de borda (cabeçalhos, CSRF, limite de
 * corpo e de tentativas por IP), troca a sessão por token de contexto e encaminha aos serviços.
 * Não tem banco nem regra de negócio. Arquitetura: docs/arquitetura/visao-geral.md.
 */
import { type DynamicModule, Global, Module } from '@nestjs/common';
import { provedoresGlobaisDoServico } from '@central/nucleo/http';
import { SaudeModule } from '@central/nucleo/saude';
import { ThrottlerModule } from '@nestjs/throttler';
import { AMBIENTE, type Ambiente } from './ambiente.js';
import { GatewayController } from './roteamento/gateway.controller.js';

@Global()
@Module({})
class AmbienteModule {}

async function servicoResponde(url: string): Promise<void> {
  const resposta = await fetch(new URL('/api/saude', url), { signal: AbortSignal.timeout(2_000) });
  if (!resposta.ok) throw new Error(`status ${resposta.status}`);
}

@Module({})
export class AppModule {
  static registrar(ambiente: Ambiente): DynamicModule {
    return {
      module: AppModule,
      imports: [
        {
          module: AmbienteModule,
          providers: [{ provide: AMBIENTE, useValue: Object.freeze({ ...ambiente }) }],
          exports: [AMBIENTE],
        },
        // Limite geral por IP REAL do cliente (o Fastify calcula a partir do proxy confiável).
        ThrottlerModule.forRoot({ throttlers: [{ ttl: 60_000, limit: 300 }] }),
        // A saúde vem ANTES do controlador "pega-tudo" (rotas fixas têm prioridade no Fastify de qualquer forma).
        SaudeModule.registrar({
          verificacoes: () => [
            { nome: 'identidade', verificar: () => servicoResponde(ambiente.IDENTIDADE_URL) },
            { nome: 'equipe', verificar: () => servicoResponde(ambiente.EQUIPE_URL) },
            { nome: 'execucao', verificar: () => servicoResponde(ambiente.EXECUCAO_URL) },
            { nome: 'desenvolvimento', verificar: () => servicoResponde(ambiente.DESENVOLVIMENTO_URL) },
          ],
        }),
      ],
      controllers: [GatewayController],
      providers: provedoresGlobaisDoServico(),
    };
  }
}
