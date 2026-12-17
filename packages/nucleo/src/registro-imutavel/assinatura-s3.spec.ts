import { describe, expect, it } from 'vitest';
import { assinarRequisicaoS3, RESUMO_DO_CORPO_VAZIO, resumoSha256 } from './assinatura-s3.js';

// Vetores do guia "Signature Calculations for the Authorization Header" da documentação do S3 (credenciais de exemplo
// da própria AWS, públicas).
const credenciais = { chave: 'AKIAIOSFODNN7EXAMPLE', segredo: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY' };
const momento = new Date('2013-05-24T00:00:00Z');
const base = 'https://examplebucket.s3.amazonaws.com';

const assinar = (metodo: string, caminho: string, cabecalhos: Record<string, string>, resumoDoCorpo: string) =>
  assinarRequisicaoS3(
    { metodo, url: new URL(caminho, base), cabecalhos, resumoDoCorpo, regiao: 'us-east-1', momento },
    credenciais,
  ).authorization;

describe('assinarRequisicaoS3', () => {
  it('GET de objeto com Range', () => {
    expect(assinar('GET', '/test.txt', { Range: 'bytes=0-9' }, RESUMO_DO_CORPO_VAZIO)).toBe(
      'AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, ' +
        'SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, ' +
        'Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41',
    );
  });

  it('PUT de objeto com corpo e caractere codificado no caminho', () => {
    const resumo = resumoSha256('Welcome to Amazon S3.');
    expect(resumo).toBe('44ce7dd67c959e0d3524ffac1771dfbba87d2b6b4b4e99e42034a8b803f8b072');
    const cabecalhos = { Date: 'Fri, 24 May 2013 00:00:00 GMT', 'x-amz-storage-class': 'REDUCED_REDUNDANCY' };
    expect(assinar('PUT', '/test%24file.text', cabecalhos, resumo)).toMatch(
      /SignedHeaders=date;host;x-amz-content-sha256;x-amz-date;x-amz-storage-class, Signature=98ad721746da40c64f1a55b78f14c238d841ea1380cd77a1b5971af0ece108bd$/,
    );
  });

  it('subrecurso sem valor (?lifecycle)', () => {
    expect(assinar('GET', '/?lifecycle', {}, RESUMO_DO_CORPO_VAZIO)).toMatch(
      /Signature=fea454ca298b7da1c68078a5d1bdbfbbe0d65c699e0f91ac7a200a0136783543$/,
    );
  });

  it('listagem com parâmetros fora de ordem', () => {
    expect(assinar('GET', '/?prefix=J&max-keys=2', {}, RESUMO_DO_CORPO_VAZIO)).toMatch(
      /Signature=34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7$/,
    );
  });
});
