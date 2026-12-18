import { Logger } from '@nestjs/common';
import type { OutboxInbox } from '@nestjs/outbox';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ESPERA_DA_PRIMEIRA_LIMPEZA_MS,
  INTERVALO_DA_LIMPEZA_MS,
  LimpezaDaCaixaDeEntrada,
  RETENCAO_DA_CAIXA_DE_ENTRADA,
} from './limpeza-da-caixa-de-entrada.js';

type Prune = OutboxInbox['prune'];

describe('LimpezaDaCaixaDeEntrada', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('limpa o que passou de 90 dias, um minuto depois da partida e depois a cada 6 horas', async () => {
    const prune = vi.fn<Prune>().mockResolvedValue(3);
    const limpeza = new LimpezaDaCaixaDeEntrada({ caixaDeEntrada: { prune } });
    limpeza.onApplicationBootstrap();

    await vi.advanceTimersByTimeAsync(ESPERA_DA_PRIMEIRA_LIMPEZA_MS - 1);
    expect(prune).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(prune).toHaveBeenCalledExactlyOnceWith(RETENCAO_DA_CAIXA_DE_ENTRADA);
    expect(RETENCAO_DA_CAIXA_DE_ENTRADA).toBe('90d');

    await vi.advanceTimersByTimeAsync(INTERVALO_DA_LIMPEZA_MS);
    expect(prune).toHaveBeenCalledTimes(2);
    await limpeza.beforeApplicationShutdown();
  });

  it('uma falha vai para o log sem o erro inteiro, e a próxima rodada tenta de novo', async () => {
    const aviso = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const prune = vi.fn<Prune>().mockRejectedValueOnce(new Error('falhou')).mockResolvedValue(0);
    const limpeza = new LimpezaDaCaixaDeEntrada({ caixaDeEntrada: { prune }, esperaInicialMs: 10, intervaloMs: 100 });
    limpeza.onApplicationBootstrap();

    await vi.advanceTimersByTimeAsync(10);
    expect(aviso).toHaveBeenCalledExactlyOnceWith('Falha na limpeza da caixa de entrada', {
      erro: expect.any(Object) as unknown,
    });
    await vi.advanceTimersByTimeAsync(100);
    expect(prune).toHaveBeenCalledTimes(2);
    await limpeza.beforeApplicationShutdown();
  });

  it('no desligamento, espera a rodada em andamento e não agenda outra', async () => {
    let terminar: (removidos: number) => void = () => undefined;
    const prune = vi.fn<Prune>().mockImplementationOnce(
      () =>
        new Promise<number>((resolver) => {
          terminar = resolver;
        }),
    );
    const limpeza = new LimpezaDaCaixaDeEntrada({ caixaDeEntrada: { prune }, esperaInicialMs: 10, intervaloMs: 100 });
    limpeza.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(10);

    let parou = false;
    const desligamento = limpeza.beforeApplicationShutdown().then(() => {
      parou = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(parou).toBe(false);
    terminar(0);
    await desligamento;

    await vi.advanceTimersByTimeAsync(1_000);
    expect(prune).toHaveBeenCalledTimes(1);
  });
});
