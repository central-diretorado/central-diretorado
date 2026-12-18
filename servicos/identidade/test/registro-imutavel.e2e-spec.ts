/**
 * Registro imutável (ADR 0032) contra um servidor S3 de verdade, com Object Lock: o adaptador assina certo, grava,
 * lista a partir de uma data e confere o bloqueio; o servidor recusa sobrescrever e apagar o que foi gravado; o usuário
 * da aplicação criado pelo infra/registro/preparar.sh não apaga; a gravação única reconhece a repetição; o usuário da
 * manutenção só grava o registro de exclusões; e a identidade não sobe sem o bloqueio.
 */
import { assinarRequisicaoS3, RegistroImutavelS3, RESUMO_DO_CORPO_VAZIO } from '@central/nucleo/registro-imutavel';
import { beforeAll, describe, expect, inject, it } from 'vitest';
import { ADMIN_DO_S3, APLICACAO_NO_S3, BUCKET_DO_REGISTRO, MANUTENCAO_NO_S3 } from './servidor-s3.js';
import { subirIdentidade } from './utilitarios.js';

// O MinIO do setup global (preparar-banco.ts). Aqui com a credencial de ADMINISTRAÇÃO, em buckets próprios, para
// provar que nem ela apaga; e com a da aplicação no bucket preparado pelo script.
const endereco = inject('registroEndereco');
const regiao = 'us-east-1';
type Credenciais = { chave: string; segredo: string };

const registro = (bucket: string, credenciais: Credenciais = ADMIN_DO_S3) =>
  new RegistroImutavelS3({ endereco, bucket, regiao, credenciais });

/** Requisição assinada crua, para o que o adaptador de propósito não faz (apagar, sobrescrever, configurar). */
async function requisitar(
  metodo: string,
  caminho: string,
  cabecalhos: Record<string, string> = {},
  credenciais: Credenciais = ADMIN_DO_S3,
) {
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
  await registro('pedidos').prepararBucket();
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
    const erro = await registro('pedidos', { ...ADMIN_DO_S3, segredo: 'segredo-errado' })
      .gravar('pedidos-atendidos', { protocolo: 'x' }, { retencaoAte: umAnoDepois() })
      .catch((e: unknown) => e);
    expect(erro).toMatchObject({ name: 'ErroDoRegistroImutavel', status: 403, codigo: 'SignatureDoesNotMatch' });
    expect(String((erro as Error).message)).not.toContain('segredo-errado');
  });
});

describe('usuário da aplicação (infra/registro/preparar.sh)', () => {
  const daAplicacao = () => registro(BUCKET_DO_REGISTRO, APLICACAO_NO_S3);

  it('grava, lista e confere o bloqueio', async () => {
    const antes = new Date();
    await expect(daAplicacao().verificarBloqueio()).resolves.toBeUndefined();
    const chave = await daAplicacao().gravar(
      'pedidos-atendidos',
      { protocolo: '20261217-UVWXYZ', tipo: 'eliminacao' },
      { retencaoAte: umAnoDepois() },
    );
    const lidos = [];
    for await (const lido of daAplicacao().listar('pedidos-atendidos', antes)) lidos.push(lido.chave);
    expect(lidos).toContain(chave);
  });

  it('não apaga, não muda o bloqueio do bucket nem usa outro bucket', async () => {
    const chave = await daAplicacao().gravar('exclusoes', { id: 'y' }, { retencaoAte: umAnoDepois() });
    const caminho = `/${BUCKET_DO_REGISTRO}/${chave}`;
    expect((await requisitar('DELETE', caminho, {}, APLICACAO_NO_S3)).status).toBe(403);
    expect((await requisitar('PUT', `/${BUCKET_DO_REGISTRO}?object-lock`, {}, APLICACAO_NO_S3)).status).toBe(403);
    expect((await requisitar('PUT', '/outro-bucket-da-aplicacao', {}, APLICACAO_NO_S3)).status).toBe(403);
    expect((await requisitar('GET', caminho, {}, APLICACAO_NO_S3)).status).toBe(200);
  });
});

describe('gravação única (registro de exclusões)', () => {
  const momento = new Date('2026-12-17T10:00:00.000Z');
  const opcoes = (identificador: string) => ({ retencaoAte: umAnoDepois(), momento, identificador });

  it('a mesma chave gravada de novo é reconhecida como repetição, sem sobrescrever', async () => {
    const r = registro('pedidos');
    const primeira = await r.gravarUmaVez('exclusoes', { versao: 1 }, opcoes('20261217-K7QX2M-equipe'));
    expect(primeira).toEqual({ chave: expect.stringMatching(/^exclusoes\/2026-12-17\//), repetido: false });
    expect(primeira.chave).toContain('20261217-K7QX2M-equipe');

    const segunda = await r.gravarUmaVez('exclusoes', { versao: 2 }, opcoes('20261217-K7QX2M-equipe'));
    expect(segunda).toEqual({ chave: primeira.chave, repetido: true });
    const lido = await requisitar('GET', `/pedidos/${primeira.chave}`);
    expect(await lido.json()).toEqual({ versao: 1 });

    const outroServico = await r.gravarUmaVez('exclusoes', { versao: 1 }, opcoes('20261217-K7QX2M-execucao'));
    expect(outroServico.repetido).toBe(false);
  });

  it('recusa um identificador que mudaria o caminho da chave', async () => {
    await expect(registro('pedidos').gravarUmaVez('exclusoes', {}, opcoes('../pedidos-atendidos/x'))).rejects.toThrow(
      /Identificador do registro fora do formato/,
    );
  });
});

describe.each(Object.entries(MANUTENCAO_NO_S3))(
  'usuário da manutenção do serviço %s (infra/registro/preparar.sh)',
  (servico, credenciais) => {
    const daManutencao = () => registro(BUCKET_DO_REGISTRO, credenciais);

    it('confere o bloqueio e grava o registro de exclusões', async () => {
      await expect(daManutencao().verificarBloqueio()).resolves.toBeUndefined();
      const { repetido } = await daManutencao().gravarUmaVez(
        'exclusoes',
        { servico },
        { retencaoAte: umAnoDepois(), momento: new Date(), identificador: `20261217-ABCDEF-${servico}` },
      );
      expect(repetido).toBe(false);
    });

    it('não grava fora de exclusoes/, não lê, não lista nem apaga', async () => {
      const erro = await daManutencao()
        .gravar('pedidos-atendidos', { protocolo: 'x' }, { retencaoAte: umAnoDepois() })
        .catch((e: unknown) => e);
      expect(erro).toMatchObject({ name: 'ErroDoRegistroImutavel', status: 403 });

      const { chave } = await daManutencao().gravarUmaVez(
        'exclusoes',
        { servico },
        { retencaoAte: umAnoDepois(), momento: new Date(), identificador: `20261217-GHJKLM-${servico}` },
      );
      const caminho = `/${BUCKET_DO_REGISTRO}/${chave}`;
      expect((await requisitar('GET', caminho, {}, credenciais)).status).toBe(403);
      expect((await requisitar('GET', `/${BUCKET_DO_REGISTRO}?list-type=2`, {}, credenciais)).status).toBe(403);
      expect((await requisitar('DELETE', caminho, {}, credenciais)).status).toBe(403);
    });
  },
);

describe('partida da identidade', () => {
  it('não sobe com um bucket sem Object Lock', async () => {
    expect((await requisitar('PUT', '/identidade-sem-bloqueio')).status).toBe(200);
    await expect(
      subirIdentidade({
        REGISTRO_BUCKET: 'identidade-sem-bloqueio',
        REGISTRO_CHAVE: ADMIN_DO_S3.chave,
        REGISTRO_SEGREDO: ADMIN_DO_S3.segredo,
      }),
    ).rejects.toThrow(/Object Lock/);
  });

  it('não sobe sem acesso ao bucket', async () => {
    await expect(subirIdentidade({ REGISTRO_SEGREDO: 'segredo-errado-da-aplicacao' })).rejects.toMatchObject({
      name: 'ErroDoRegistroImutavel',
      status: 403,
    });
  });
});
