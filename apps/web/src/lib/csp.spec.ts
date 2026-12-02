import { describe, expect, it } from 'vitest';
import { gerarNonce, montarCsp } from './csp';

describe('montarCsp', () => {
  it('em produção: só scripts com nonce, sem eval, sem enquadramento, força https', () => {
    const csp = montarCsp('abc123', false);
    expect(csp).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(csp).not.toContain('unsafe-eval');
    expect(csp).not.toContain('unsafe-inline');
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain('upgrade-insecure-requests');
  });

  it("em desenvolvimento permite 'unsafe-eval' (depuração do React) e não força https", () => {
    const csp = montarCsp('abc123', true);
    expect(csp).toContain("'unsafe-eval'");
    expect(csp).not.toContain('upgrade-insecure-requests');
  });

  it('gera nonces diferentes a cada chamada', () => {
    expect(gerarNonce()).not.toBe(gerarNonce());
  });
});
