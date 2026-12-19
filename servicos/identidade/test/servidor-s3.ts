/**
 * Servidor S3 local dos testes (MinIO), com o registro imutável preparado pelo MESMO script do docker-compose
 * (infra/registro/preparar.sh): bucket com Object Lock, o usuário da aplicação, que não apaga, e o da manutenção da
 * equipe, da execução e do desenvolvimento, que só gravam o registro de exclusões.
 */
import { fileURLToPath } from 'node:url';
import { GenericContainer, type StartedTestContainer, Wait } from 'testcontainers';

import { imagemDoRegistro } from '../../../scripts/imagem-do-registro.mjs';

/**
 * MinIO compilado pela Chainguard (o MinIO não publica mais imagem própria, ADR 0032), fixado por digest. Lido do
 * serviço `registro` do docker-compose.yml, para o teste sempre usar a mesma imagem do compose.
 */
export const IMAGEM_S3 = imagemDoRegistro();

/** Credenciais só deste container de teste. */
export const ADMIN_DO_S3 = { chave: 'admin-registro-teste', segredo: 'admin-registro-teste-segredo' };
export const APLICACAO_NO_S3 = { chave: 'identidade-teste', segredo: 'identidade-registro-teste' };
/** Os usuários `<serviço>-manutencao`, também criados pelo script: só gravam em `exclusoes/` (ADR 0032). */
export const MANUTENCAO_NO_S3 = {
  equipe: { chave: 'equipe-manutencao', segredo: 'equipe-manutencao-registro-teste' },
  execucao: { chave: 'execucao-manutencao', segredo: 'execucao-manutencao-registro-teste' },
  desenvolvimento: { chave: 'desenvolvimento-manutencao', segredo: 'desenvolvimento-manutencao-registro-teste' },
} as const;
export const BUCKET_DO_REGISTRO = 'central-registro-teste';

export interface ServidorS3 {
  readonly container: StartedTestContainer;
  /** Endereço visto de fora do container, para o serviço e os testes. */
  readonly endereco: string;
}

export async function subirServidorS3(): Promise<ServidorS3> {
  const container = await new GenericContainer(IMAGEM_S3)
    .withCommand(['server', '/data', '--address', ':9000'])
    .withEnvironment({ MINIO_ROOT_USER: ADMIN_DO_S3.chave, MINIO_ROOT_PASSWORD: ADMIN_DO_S3.segredo })
    .withCopyFilesToContainer([
      {
        source: fileURLToPath(new URL('../../../infra/registro/preparar.sh', import.meta.url)),
        target: '/tmp/preparar.sh',
        mode: 0o644,
      },
    ])
    .withExposedPorts(9000)
    .withWaitStrategy(Wait.forHttp('/minio/health/ready', 9000))
    .start();
  const preparo = await container.exec(['sh', '/tmp/preparar.sh'], {
    env: {
      REGISTRO_ENDERECO: 'http://localhost:9000',
      REGISTRO_BUCKET: BUCKET_DO_REGISTRO,
      REGISTRO_ADMIN_CHAVE: ADMIN_DO_S3.chave,
      REGISTRO_ADMIN_SEGREDO: ADMIN_DO_S3.segredo,
      REGISTRO_APP_CHAVE: APLICACAO_NO_S3.chave,
      REGISTRO_APP_SEGREDO: APLICACAO_NO_S3.segredo,
      REGISTRO_MANUTENCAO_EQUIPE_SEGREDO: MANUTENCAO_NO_S3.equipe.segredo,
      REGISTRO_MANUTENCAO_EXECUCAO_SEGREDO: MANUTENCAO_NO_S3.execucao.segredo,
      REGISTRO_MANUTENCAO_DESENVOLVIMENTO_SEGREDO: MANUTENCAO_NO_S3.desenvolvimento.segredo,
    },
  });
  if (preparo.exitCode !== 0) {
    await container.stop();
    throw new Error(`infra/registro/preparar.sh falhou (código ${preparo.exitCode}):\n${preparo.output}`);
  }
  return { container, endereco: `http://${container.getHost()}:${container.getMappedPort(9000)}` };
}
