/**
 * Verificações de saúde para o orquestrador de containers (sem dados sensíveis, sem login).
 * - GET /api/saude        -> o processo está vivo (liveness)
 * - GET /api/saude/pronto -> as dependências respondem (readiness); 503 se alguma falhar
 */
import {
  Controller,
  type DynamicModule,
  Get,
  Inject,
  Logger,
  Module,
  ServiceUnavailableException,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { Publico } from '../acesso/decoradores.js';

export interface VerificacaoDeSaude {
  nome: string;
  verificar: () => Promise<unknown>;
}

const VERIFICACOES = Symbol('VERIFICACOES_DE_SAUDE');

@Controller('saude')
@Publico()
@SkipThrottle()
class SaudeController {
  private readonly logger = new Logger('Saude');

  constructor(@Inject(VERIFICACOES) private readonly verificacoes: VerificacaoDeSaude[]) {}

  @Get()
  vivo(): { status: 'ok' } {
    return { status: 'ok' };
  }

  @Get('pronto')
  async pronto(): Promise<{ status: 'ok' }> {
    for (const verificacao of this.verificacoes) {
      try {
        await verificacao.verificar();
      } catch {
        this.logger.warn('Dependência indisponível', { dependencia: verificacao.nome });
        // A resposta não diz QUAL dependência falhou (informação útil para um atacante); o log diz.
        throw new ServiceUnavailableException({ codigo: 'INDISPONIVEL', message: 'Serviço indisponível.' });
      }
    }
    return { status: 'ok' };
  }
}

@Module({})
export class SaudeModule {
  /** `verificacoes` recebe os provedores injetados (na ordem de `inject`) e devolve as verificações. */
  static registrar(opcoes: {
    inject?: (string | symbol | Function)[];
    verificacoes: (...dependencias: never[]) => VerificacaoDeSaude[];
  }): DynamicModule {
    return {
      module: SaudeModule,
      controllers: [SaudeController],
      providers: [{ provide: VERIFICACOES, inject: opcoes.inject ?? [], useFactory: opcoes.verificacoes }],
    };
  }
}
