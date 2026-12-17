/**
 * Registro imutável (ADR 0032) contra um servidor S3 de verdade, com Object Lock: o adaptador assina certo, grava,
 * lista a partir de uma data e confere o bloqueio; e o servidor recusa sobrescrever e apagar o que foi gravado.
 */
import { assinarRequisicaoS3, RegistroImutavelS3, RESUMO_DO_CORPO_VAZIO } from '@central/nucleo/registro-imutavel';
import { GenericContainer, type StartedTestContainer, Wait } from 'testcontainers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Servidor S3 local: MinIO RELEASE.2026-12-07 compilado pela Chainguard (linux/amd64, publicado em 10/12/2026), fixado
// por digest. O MinIO não publica mais imagem própria (ADR 0032). Credenciais só deste container de teste.
const IMAGEM_S3 = 'cgr.dev/chainguard/minio@sha256:08eee773470fdd927f7f3e15cced39a8b15ab0f482ce7eb1e51dd0511ce97218';
const credenciais = { chave: 'registro-teste', segredo: 'registro-teste-segredo' };
const regiao = 'us-east-1';

let servidor: StartedTestContainer;
let endereco: string;
const registro = (bucket: string, segredo = credenciais.segredo) =>
  new RegistroImutavelS3({ endereco, bucket, regiao, credenciais: { ...credenciais, segredo } });

/** Requisição assinada crua, para o que o adaptador de propósito não faz (apagar, sobrescrever). */
async function requisitar(metodo: string, caminho: string, cabecalhos: Record<string, string> = {}) {
  const url = new URL(caminho, endereco);
  const assinados = assinarRequisicaoS3(
    { metodo, url, cabecalhos, resumoDoCorpo: RESUMO_DO_CORPO_VAZIO, regiao, momento: new Date() },
    credenciais,
  );
  delete assinados['host'];
  return fetch(url, { method: metodo, headers: assinados });
}

const umAnoDepois = () => new Date(Date.now() + 365 * 24 * 3600 * 1000);

beforeAll(async () => {
  servidor = await new GenericContainer(IMAGEM_S3)
    .withCommand(['server', '/tmp/dados'])
    .withEnvironment({ MINIO_ROOT_USER: credenciais.chave, MINIO_ROOT_PASSWORD: credenciais.segredo })
    .withExposedPorts(9000)
    .withWaitStrategy(Wait.forHttp('/minio/health/ready', 9000))
    .start();
  endereco = `http://${servidor.getHost()}:${servidor.getMappedPort(9000)}`;
  await registro('pedidos').prepararBucket();
});

afterAll(async () => {
  await servidor?.stop();
});

describe('registro imutável (S3 com Object Lock)', () => {
  it('a preparação é repetível e o bloqueio confere', async () => {
    await registro('pedidos').prepararBucket();
    await expect(registro('pedidos').verificarBloqueio()).resolves.toBeUndefined();
  });

  it('grava e lista a partir de uma data, em ordem de gravação', async () => {
    const antes = new Date();
    const r = registro('pedidos');
    const primeira = await r.gravar(
      'pedidos-atendidos',
      { protocolo: '20261217-ABCDEF', tipo: 'eliminacao' },
      { retencaoAte: umAnoDepois() },
    );
    const segunda = await r.gravar(
      'pedidos-atendidos',
      { protocolo: '20261217-GHJKLM', tipo: 'oposicao' },
      { retencaoAte: umAnoDepois() },
    );
    await r.gravar('exclusoes', { servico: 'equipe', id: 'x' }, { retencaoAte: umAnoDepois() });

    const lidos = [];
    for await (const lido of r.listar('pedidos-atendidos', antes)) lidos.push(lido);
    expect(lidos.map((l) => l.chave)).toEqual([primeira, segunda]);
    expect(lidos[0]!.conteudo).toEqual({ protocolo: '20261217-ABCDEF', tipo: 'eliminacao' });

    const depois = [];
    for await (const lido of r.listar('pedidos-atendidos', new Date(Date.now() + 1000))) depois.push(lido);
    expect(depois).toEqual([]);
  });

  it('o servidor recusa sobrescrever e apagar a versão gravada', async () => {
    const chave = await registro('pedidos').gravar(
      'pedidos-atendidos',
      { protocolo: '20261217-NPQRST' },
      { retencaoAte: umAnoDepois() },
    );
    // Sobrescrever com If-None-Match: o objeto já existe.
    expect((await requisitar('PUT', `/pedidos/${chave}`, { 'if-none-match': '*' })).status).toBe(412);
    // Apagar a versão protegida, mesmo com a credencial raiz do servidor.
    const versoes = await (await requisitar('GET', `/pedidos?versions=&prefix=${encodeURIComponent(chave)}`)).text();
    const versao = /<VersionId>([^<]+)<\/VersionId>/.exec(versoes)?.[1];
    expect(versao).toBeTruthy();
    const apagar = await requisitar('DELETE', `/pedidos/${chave}?versionId=${encodeURIComponent(versao!)}`);
    // O código varia por servidor (AWS: 403 AccessDenied; MinIO: 400 "WORM protected"); o que importa é a recusa.
    expect(apagar.ok).toBe(false);
    // Nem com o pedido de ignorar a governança: em modo compliance não há quem ignore.
    const ignorar = await requisitar('DELETE', `/pedidos/${chave}?versionId=${encodeURIComponent(versao!)}`, {
      'x-amz-bypass-governance-retention': 'true',
    });
    expect(ignorar.ok).toBe(false);
    const ainda = await requisitar('GET', `/pedidos/${chave}?versionId=${encodeURIComponent(versao!)}`);
    expect(ainda.status).toBe(200);
  });

  it('recusa retenção que não termina no futuro', async () => {
    await expect(
      registro('pedidos').gravar('pedidos-atendidos', { protocolo: 'x' }, { retencaoAte: new Date(Date.now() - 1000) }),
    ).rejects.toThrow(/futuro/);
  });

  it('a verificação de partida falha num bucket sem bloqueio', async () => {
    expect((await requisitar('PUT', '/sem-bloqueio')).status).toBe(200);
    await expect(registro('sem-bloqueio').verificarBloqueio()).rejects.toThrow(/Object Lock/);
  });

  it('credencial errada vira erro com o código do S3, sem o segredo na mensagem', async () => {
    const erro = await registro('pedidos', 'segredo-errado')
      .gravar('pedidos-atendidos', { protocolo: 'x' }, { retencaoAte: umAnoDepois() })
      .catch((e: unknown) => e);
    expect(erro).toMatchObject({ name: 'ErroDoRegistroImutavel', status: 403, codigo: 'SignatureDoesNotMatch' });
    expect(String((erro as Error).message)).not.toContain('segredo');
  });
});
