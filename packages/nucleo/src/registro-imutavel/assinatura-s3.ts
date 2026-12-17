/**
 * Assinatura AWS Signature Version 4 das requisições ao S3, com node:crypto.
 *
 * Por que sem o SDK da AWS: o adaptador usa cinco operações (gravar, ler, listar e duas consultas de configuração), e
 * o @aws-sdk/client-s3 traria mais de cem pacotes para o lockfile, cada um sujeito à política de dependências. A
 * assinatura é pequena e tem vetores de teste públicos da AWS (assinatura-s3.spec.ts); o teste de integração confere
 * contra um servidor S3 de verdade.
 */
import { createHash, createHmac } from 'node:crypto';

export interface CredenciaisS3 {
  readonly chave: string;
  readonly segredo: string;
}

export interface RequisicaoParaAssinar {
  readonly metodo: string;
  readonly url: URL;
  /** Cabeçalhos que entram na assinatura (o host entra sempre). Nomes em qualquer caixa. */
  readonly cabecalhos: Readonly<Record<string, string>>;
  /** SHA-256 em hexadecimal do corpo (o de corpo vazio, se não houver). */
  readonly resumoDoCorpo: string;
  readonly regiao: string;
  readonly momento: Date;
}

export const RESUMO_DO_CORPO_VAZIO = createHash('sha256').update('').digest('hex');

export const resumoSha256 = (dados: string | Buffer) => createHash('sha256').update(dados).digest('hex');

const hmac = (chave: string | Buffer, texto: string) => createHmac('sha256', chave).update(texto, 'utf8').digest();

/** Codificação da RFC 3986 que a AWS exige: só A-Z a-z 0-9 - _ . ~ ficam como estão. */
export function codificarParaAws(texto: string): string {
  return encodeURIComponent(texto).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

/** Data no formato da AWS: 20130524T000000Z. */
export const dataDaAws = (momento: Date) =>
  momento
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');

/**
 * Devolve os cabeçalhos a mandar: os recebidos, mais host, x-amz-date, x-amz-content-sha256 e Authorization.
 * O caminho da URL já deve vir codificado segmento a segmento (como o S3 o recebe).
 */
export function assinarRequisicaoS3(
  requisicao: RequisicaoParaAssinar,
  credenciais: CredenciaisS3,
): Record<string, string> {
  const { metodo, url, regiao, momento, resumoDoCorpo } = requisicao;
  const data = dataDaAws(momento);
  const dia = data.slice(0, 8);
  const cabecalhos: Record<string, string> = {};
  for (const [nome, valor] of Object.entries(requisicao.cabecalhos)) cabecalhos[nome.toLowerCase()] = valor;
  cabecalhos['host'] = url.host;
  cabecalhos['x-amz-date'] = data;
  cabecalhos['x-amz-content-sha256'] = resumoDoCorpo;

  const nomes = Object.keys(cabecalhos).sort();
  const cabecalhosCanonicos = nomes
    .map((nome) => `${nome}:${cabecalhos[nome]!.trim().replace(/\s+/g, ' ')}\n`)
    .join('');
  const cabecalhosAssinados = nomes.join(';');
  const consulta = [...url.searchParams.entries()]
    .map(([nome, valor]) => [codificarParaAws(nome), codificarParaAws(valor)] as const)
    .sort(([a, x], [b, y]) => (a === b ? (x < y ? -1 : x > y ? 1 : 0) : a < b ? -1 : 1))
    .map(([nome, valor]) => `${nome}=${valor}`)
    .join('&');
  const requisicaoCanonica = [
    metodo,
    url.pathname || '/',
    consulta,
    cabecalhosCanonicos,
    cabecalhosAssinados,
    resumoDoCorpo,
  ].join('\n');

  const escopo = `${dia}/${regiao}/s3/aws4_request`;
  const textoParaAssinar = ['AWS4-HMAC-SHA256', data, escopo, resumoSha256(requisicaoCanonica)].join('\n');
  const chaveDeAssinatura = hmac(hmac(hmac(hmac(`AWS4${credenciais.segredo}`, dia), regiao), 's3'), 'aws4_request');
  const assinatura = createHmac('sha256', chaveDeAssinatura).update(textoParaAssinar, 'utf8').digest('hex');

  return {
    ...cabecalhos,
    authorization:
      `AWS4-HMAC-SHA256 Credential=${credenciais.chave}/${escopo}, ` +
      `SignedHeaders=${cabecalhosAssinados}, Signature=${assinatura}`,
  };
}
