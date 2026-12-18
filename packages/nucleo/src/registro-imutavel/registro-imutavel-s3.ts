/**
 * Adaptador S3 do RegistroImutavel: cada registro é um objeto JSON novo, gravado com Object Lock em modo compliance
 * (nem a conta raiz apaga ou altera antes do fim da retenção) e com If-None-Match: * (nunca sobrescreve).
 *
 * Funciona com qualquer serviço compatível com S3 que tenha Object Lock: no desenvolvimento, nos testes e na
 * demonstração, um servidor S3 local no compose; em produção, o do provedor (ADR 0032, "Lista de pedidos atendidos").
 */
import { createHash, randomUUID } from 'node:crypto';
import {
  assinarRequisicaoS3,
  codificarParaAws,
  type CredenciaisS3,
  RESUMO_DO_CORPO_VAZIO,
  resumoSha256,
} from './assinatura-s3.js';
import {
  type ColecaoDoRegistro,
  type ConteudoDoRegistro,
  ErroDoRegistroImutavel,
  type OpcoesDaGravacaoUnica,
  type RegistroGravado,
  type RegistroImutavel,
} from './registro-imutavel.js';

export interface OpcoesDoRegistroImutavelS3 {
  /** Endereço do serviço S3, sem o bucket. Ex.: https://s3.sa-east-1.amazonaws.com ou http://registro-imutavel:9000 */
  readonly endereco: string;
  readonly bucket: string;
  readonly regiao: string;
  readonly credenciais: CredenciaisS3;
  /** 'caminho': endereco/bucket/chave (servidores locais). 'subdominio': bucket.host/chave. Padrão: 'caminho'. */
  readonly estilo?: 'caminho' | 'subdominio';
  /** Limite de cada requisição. Padrão: 10 s. */
  readonly limiteMs?: number;
}

// Uma expressão literal por tag lida das respostas do S3 (nada montado em tempo de execução). O matchAll copia a
// expressão, então o lastIndex da compartilhada não muda.
const TAGS_DO_S3 = {
  Code: /<Code>([^<]*)<\/Code>/g,
  IsTruncated: /<IsTruncated>([^<]*)<\/IsTruncated>/g,
  Key: /<Key>([^<]*)<\/Key>/g,
  NextContinuationToken: /<NextContinuationToken>([^<]*)<\/NextContinuationToken>/g,
  ObjectLockEnabled: /<ObjectLockEnabled>([^<]*)<\/ObjectLockEnabled>/g,
  Status: /<Status>([^<]*)<\/Status>/g,
} as const;

/** Valores de uma tag num XML do S3 (respostas pequenas e de formato fixo), com as entidades decodificadas. */
export function valoresDaTag(xml: string, tag: keyof typeof TAGS_DO_S3): string[] {
  return [...xml.matchAll(TAGS_DO_S3[tag])].map(([, valor]) =>
    valor!
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&'),
  );
}

/** Momento compacto e ordenável que vai na chave: 20261217T094515123Z. */
const momentoNaChave = (momento: Date) => momento.toISOString().replace(/[-:.]/g, '');
const diaNaChave = (momento: Date) => momento.toISOString().slice(0, 10);

/** Identificador fixo na chave (gravarUmaVez): nada de barra, ponto ou espaço. */
const IDENTIFICADOR_NA_CHAVE = /^[A-Za-z0-9-]{1,100}$/;

/**
 * Chave do registro: <coleção>/<AAAA-MM-DD>/<momento>-<id>.json, em ordem de gravação na listagem. O id é um UUID
 * aleatório; na gravação única, o identificador fixo de quem grava.
 */
export function chaveDoRegistro(colecao: ColecaoDoRegistro, momento: Date, id: string = randomUUID()): string {
  return `${colecao}/${diaNaChave(momento)}/${momentoNaChave(momento)}-${id}.json`;
}

/** O momento de gravação a partir da chave (o S3 não garante a data de criação em todos os provedores). */
export function momentoDaChave(chave: string): Date | undefined {
  const partes = /\/(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(\d{3})Z-[^/]+\.json$/.exec(chave);
  if (!partes) return undefined;
  const [, ano, mes, dia, hora, minuto, segundo, ms] = partes;
  return new Date(`${ano}-${mes}-${dia}T${hora}:${minuto}:${segundo}.${ms}Z`);
}

export class RegistroImutavelS3 implements RegistroImutavel {
  constructor(private readonly opcoes: OpcoesDoRegistroImutavelS3) {}

  async gravar(colecao: ColecaoDoRegistro, conteudo: ConteudoDoRegistro, opcoes: { retencaoAte: Date }) {
    const agora = new Date();
    const chave = chaveDoRegistro(colecao, agora);
    await this.gravarNaChave(chave, conteudo, opcoes.retencaoAte, agora);
    return chave;
  }

  async gravarUmaVez(colecao: ColecaoDoRegistro, conteudo: ConteudoDoRegistro, opcoes: OpcoesDaGravacaoUnica) {
    if (!IDENTIFICADOR_NA_CHAVE.test(opcoes.identificador)) {
      throw new ErroDoRegistroImutavel('Identificador do registro fora do formato (letras, números e hífen).');
    }
    const chave = chaveDoRegistro(colecao, opcoes.momento, opcoes.identificador);
    try {
      await this.gravarNaChave(chave, conteudo, opcoes.retencaoAte, new Date());
      return { chave, repetido: false };
    } catch (erro) {
      // If-None-Match: * recusa com 412 quando a chave já existe: a gravação anterior chegou. Nada é sobrescrito.
      if (erro instanceof ErroDoRegistroImutavel && erro.status === 412) return { chave, repetido: true };
      throw erro;
    }
  }

  private async gravarNaChave(chave: string, conteudo: ConteudoDoRegistro, retencaoAte: Date, agora: Date) {
    if (!(retencaoAte.getTime() > agora.getTime())) {
      throw new ErroDoRegistroImutavel('A retenção do registro precisa terminar no futuro.');
    }
    const corpo = Buffer.from(JSON.stringify(conteudo), 'utf8');
    await this.requisitar('PUT', chave, {
      corpo,
      cabecalhos: {
        'content-type': 'application/json',
        // O S3 exige um resumo do corpo na gravação com bloqueio.
        'content-md5': createHash('md5').update(corpo).digest('base64'),
        'if-none-match': '*',
        'x-amz-object-lock-mode': 'COMPLIANCE',
        'x-amz-object-lock-retain-until-date': retencaoAte.toISOString(),
      },
    });
  }

  async *listar(colecao: ColecaoDoRegistro, desde: Date): AsyncIterable<RegistroGravado> {
    let continuacao: string | undefined;
    do {
      const consulta: Record<string, string> = { 'list-type': '2', prefix: `${colecao}/` };
      // A chave começa pelo dia: tudo antes do dia de `desde` fica de fora da listagem.
      if (continuacao) consulta['continuation-token'] = continuacao;
      else consulta['start-after'] = `${colecao}/${diaNaChave(desde)}`;
      const xml = await this.requisitar('GET', '', { consulta }).then((resposta) => resposta.text());
      for (const chave of valoresDaTag(xml, 'Key')) {
        const gravadoEm = momentoDaChave(chave);
        if (!gravadoEm || gravadoEm < desde) continue;
        const resposta = await this.requisitar('GET', chave);
        yield { chave, gravadoEm, conteudo: (await resposta.json()) as ConteudoDoRegistro };
      }
      continuacao =
        valoresDaTag(xml, 'IsTruncated')[0] === 'true' ? valoresDaTag(xml, 'NextContinuationToken')[0] : undefined;
    } while (continuacao);
  }

  async verificarBloqueio() {
    // Bucket criado sem bloqueio não tem configuração: o S3 responde ObjectLockConfigurationNotFoundError.
    const bloqueio = await this.requisitar('GET', '', { consulta: { 'object-lock': '' } })
      .then((r) => r.text())
      .catch((erro: unknown) => {
        if (erro instanceof ErroDoRegistroImutavel && erro.codigo === 'ObjectLockConfigurationNotFoundError') return '';
        throw erro;
      });
    const versionamento = await this.requisitar('GET', '', { consulta: { versioning: '' } }).then((r) => r.text());
    if (valoresDaTag(bloqueio, 'ObjectLockEnabled')[0] !== 'Enabled') {
      throw new ErroDoRegistroImutavel('O bucket do registro imutável está sem Object Lock.');
    }
    if (valoresDaTag(versionamento, 'Status')[0] !== 'Enabled') {
      throw new ErroDoRegistroImutavel('O bucket do registro imutável está sem versionamento.');
    }
  }

  /**
   * Cria o bucket com versionamento e bloqueio (o bloqueio só liga na criação). Uso só na preparação do ambiente, com
   * credenciais de administração: a aplicação não deve ter permissão de criar bucket.
   */
  async prepararBucket() {
    const { regiao } = this.opcoes;
    const corpo =
      regiao === 'us-east-1'
        ? undefined
        : Buffer.from(
            `<CreateBucketConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><LocationConstraint>${regiao}</LocationConstraint></CreateBucketConfiguration>`,
          );
    try {
      await this.requisitar('PUT', '', { corpo, cabecalhos: { 'x-amz-bucket-object-lock-enabled': 'true' } });
    } catch (erro) {
      if (!(erro instanceof ErroDoRegistroImutavel && erro.codigo === 'BucketAlreadyOwnedByYou')) throw erro;
    }
    await this.verificarBloqueio();
  }

  private url(chave: string, consulta: Record<string, string> = {}) {
    const base = new URL(this.opcoes.endereco);
    const caminhoDaChave = chave.split('/').map(codificarParaAws).join('/');
    const url =
      (this.opcoes.estilo ?? 'caminho') === 'caminho'
        ? new URL(`${base.origin}/${codificarParaAws(this.opcoes.bucket)}/${caminhoDaChave}`)
        : new URL(`${base.protocol}//${this.opcoes.bucket}.${base.host}/${caminhoDaChave}`);
    for (const [nome, valor] of Object.entries(consulta)) url.searchParams.set(nome, valor);
    return url;
  }

  private async requisitar(
    metodo: 'GET' | 'PUT',
    chave: string,
    {
      corpo,
      cabecalhos = {},
      consulta,
    }: { corpo?: Buffer; cabecalhos?: Record<string, string>; consulta?: Record<string, string> } = {},
  ): Promise<Response> {
    const url = this.url(chave, consulta);
    const assinados = assinarRequisicaoS3(
      {
        metodo,
        url,
        cabecalhos,
        resumoDoCorpo: corpo ? resumoSha256(corpo) : RESUMO_DO_CORPO_VAZIO,
        regiao: this.opcoes.regiao,
        momento: new Date(),
      },
      this.opcoes.credenciais,
    );
    // O fetch monta o host sozinho e recusa o cabeçalho; ele vai igual ao da URL assinada.
    delete assinados['host'];
    let resposta: Response;
    try {
      resposta = await fetch(url, {
        method: metodo,
        headers: assinados,
        ...(corpo ? { body: corpo } : {}),
        signal: AbortSignal.timeout(this.opcoes.limiteMs ?? 10_000),
      });
    } catch (erro) {
      throw new ErroDoRegistroImutavel('Sem resposta do registro imutável.', undefined, (erro as Error).name, true);
    }
    if (!resposta.ok) {
      const codigo = valoresDaTag(await resposta.text(), 'Code')[0];
      throw new ErroDoRegistroImutavel(
        `O registro imutável recusou a requisição (${metodo}).`,
        resposta.status,
        codigo,
      );
    }
    return resposta;
  }
}
