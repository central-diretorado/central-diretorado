import { randomUUID } from 'node:crypto';
import { SignJWT, importJWK } from 'jose';
import { describe, expect, it } from 'vitest';
import { gerarChavePrivadaDeContexto } from './chaves.js';
import {
  chavePublicaDe,
  type ContextoAutenticado,
  emitirTokenDeContexto,
  TokenDeContextoInvalido,
  verificadorPorJwksLocal,
} from './token-de-contexto.js';

const contexto: ContextoAutenticado = {
  usuarioId: randomUUID(),
  unidadeId: randomUUID(),
  papel: 'diretora',
  nome: 'Diretora Teste',
  sessaoId: randomUUID(),
};

describe('token de contexto', () => {
  const chave = gerarChavePrivadaDeContexto('chave-1');
  const verificar = verificadorPorJwksLocal({ keys: [chavePublicaDe(chave)] });

  it('a chave pública publicada não contém a parte privada', () => {
    expect(chavePublicaDe(chave)).not.toHaveProperty('d');
    expect(chave).toHaveProperty('d');
  });

  it('ida e volta: o que a identidade assina, o serviço verifica', async () => {
    const token = await emitirTokenDeContexto(chave, contexto);
    await expect(verificar(token)).resolves.toEqual(contexto);
  });

  it('recusa token assinado por outra chave (serviço comprometido não fabrica token)', async () => {
    const intrusa = gerarChavePrivadaDeContexto('chave-1'); // até com o mesmo kid
    const token = await emitirTokenDeContexto(intrusa, contexto);
    await expect(verificar(token)).rejects.toBeInstanceOf(TokenDeContextoInvalido);
  });

  it('recusa token adulterado', async () => {
    const token = await emitirTokenDeContexto(chave, contexto);
    const [cabecalho, corpo, assinatura] = token.split('.');
    const corpoAlterado = Buffer.from(
      JSON.stringify({ ...JSON.parse(Buffer.from(corpo!, 'base64url').toString()), uni: randomUUID() }),
    ).toString('base64url');
    await expect(verificar(`${cabecalho}.${corpoAlterado}.${assinatura}`)).rejects.toBeInstanceOf(
      TokenDeContextoInvalido,
    );
  });

  it('recusa token expirado, de outro emissor, de outro público ou de outro tipo', async () => {
    const privada = await importJWK(chave, 'EdDSA');
    const base = () =>
      new SignJWT({ uni: contexto.unidadeId, pap: 'diretora', nom: 'X', sid: contexto.sessaoId })
        .setSubject(contexto.usuarioId)
        .setJti(randomUUID())
        .setIssuedAt();
    const casos = [
      base()
        .setProtectedHeader({ alg: 'EdDSA', kid: 'chave-1', typ: 'central-contexto+jwt' })
        .setIssuer('central-identidade')
        .setAudience('central-servicos')
        .setIssuedAt(Math.floor(Date.now() / 1000) - 600)
        .setExpirationTime(Math.floor(Date.now() / 1000) - 500),
      base()
        .setProtectedHeader({ alg: 'EdDSA', kid: 'chave-1', typ: 'central-contexto+jwt' })
        .setIssuer('outro-emissor')
        .setAudience('central-servicos')
        .setExpirationTime('60s'),
      base()
        .setProtectedHeader({ alg: 'EdDSA', kid: 'chave-1', typ: 'central-contexto+jwt' })
        .setIssuer('central-identidade')
        .setAudience('outro-publico')
        .setExpirationTime('60s'),
      base()
        .setProtectedHeader({ alg: 'EdDSA', kid: 'chave-1', typ: 'JWT' })
        .setIssuer('central-identidade')
        .setAudience('central-servicos')
        .setExpirationTime('60s'),
    ];
    for (const caso of casos) {
      await expect(verificar(await caso.sign(privada))).rejects.toBeInstanceOf(TokenDeContextoInvalido);
    }
  });

  it('recusa token sem assinatura (alg "none") e lixo', async () => {
    const semAssinatura = `${Buffer.from('{"alg":"none","typ":"central-contexto+jwt"}').toString('base64url')}.${Buffer.from(
      JSON.stringify({ sub: contexto.usuarioId, iss: 'central-identidade', aud: 'central-servicos' }),
    ).toString('base64url')}.`;
    await expect(verificar(semAssinatura)).rejects.toBeInstanceOf(TokenDeContextoInvalido);
    await expect(verificar('nao-e-um-token')).rejects.toBeInstanceOf(TokenDeContextoInvalido);
  });
});
