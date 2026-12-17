import { type DynamicModule, Global, Inject, Module, type OnApplicationBootstrap } from '@nestjs/common';
import type { RegistroImutavel } from './registro-imutavel.js';
import { type OpcoesDoRegistroImutavelS3, RegistroImutavelS3 } from './registro-imutavel-s3.js';

/** Token de injeção do registro imutável (a porta, não o adaptador). */
export const REGISTRO_IMUTAVEL = Symbol('REGISTRO_IMUTAVEL');

/**
 * Registro imutável do serviço (ADR 0032): o adaptador S3 e a verificação na partida. O serviço não sobe se o bucket
 * não tiver Object Lock e versionamento, como na verificação de segurança do banco: sem o bloqueio, a lista de pedidos
 * atendidos poderia ser apagada, e a restauração de um backup traria de volta dados eliminados.
 */
@Global()
@Module({})
export class RegistroImutavelModule implements OnApplicationBootstrap {
  constructor(@Inject(REGISTRO_IMUTAVEL) private readonly registro: RegistroImutavel) {}

  static registrar(opcoes: OpcoesDoRegistroImutavelS3): DynamicModule {
    return {
      module: RegistroImutavelModule,
      providers: [{ provide: REGISTRO_IMUTAVEL, useFactory: () => new RegistroImutavelS3(opcoes) }],
      exports: [REGISTRO_IMUTAVEL],
    };
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.registro.verificarBloqueio();
  }
}
