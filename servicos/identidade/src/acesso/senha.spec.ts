import { describe, expect, it } from 'vitest';
import { gerarHashDeSenha, verificarSenha } from './senha.js';

describe('hash de senha', () => {
  it('usa Argon2id com os parâmetros mínimos da OWASP', async () => {
    const hash = await gerarHashDeSenha('uma senha longa e secreta');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(hash).toContain('m=19456,t=2,p=1');
  });

  it('confere a senha certa e recusa a errada', async () => {
    const hash = await gerarHashDeSenha('uma senha longa e secreta');
    await expect(verificarSenha(hash, 'uma senha longa e secreta')).resolves.toBe(true);
    await expect(verificarSenha(hash, 'outra senha qualquer')).resolves.toBe(false);
  });

  it('trata hash corrompido como senha errada, sem lançar erro', async () => {
    await expect(verificarSenha('nao-e-um-hash', 'qualquer')).resolves.toBe(false);
  });
});
