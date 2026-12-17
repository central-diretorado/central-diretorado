import { Logger } from '@nestjs/common';
import type { ChannelWrapper } from 'amqp-connection-manager';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TransporteRabbitMq } from './transporte-rabbitmq.js';

// Porta sem broker: a conexão falha em segundo plano e o teste não depende do RabbitMQ.
const URL_SEM_BROKER = 'amqp://teste:teste@127.0.0.1:1/central';

function canalDe(transporte: TransporteRabbitMq): ChannelWrapper {
  return (transporte as unknown as { canal: ChannelWrapper }).canal;
}

describe('TransporteRabbitMq', () => {
  const abertos: TransporteRabbitMq[] = [];
  afterEach(async () => {
    vi.restoreAllMocks();
    await Promise.all(abertos.splice(0).map((transporte) => transporte.fechar()));
  });

  it('erro do canal vai para o log e não derruba o processo', () => {
    const aviso = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const transporte = new TransporteRabbitMq({ url: URL_SEM_BROKER, origem: 'equipe' });
    abertos.push(transporte);

    // Sem ouvinte, emit('error') lança a exceção: é o que derrubava o serviço.
    expect(() =>
      canalDe(transporte).emit('error', new Error('Channel ended, no reply will be forthcoming'), {
        name: 'publicador-equipe',
      }),
    ).not.toThrow();
    expect(aviso).toHaveBeenCalledWith(
      'Falha no canal do RabbitMQ',
      expect.objectContaining({
        origem: 'equipe',
        tipo: 'Error',
        mensagem: 'Channel ended, no reply will be forthcoming',
      }),
    );
  });

  it('o log não leva a URL de conexão, que tem a senha', () => {
    const aviso = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const transporte = new TransporteRabbitMq({ url: URL_SEM_BROKER, origem: 'equipe' });
    abertos.push(transporte);

    canalDe(transporte).emit('error', new Error('falha'), { name: 'publicador-equipe' });
    expect(JSON.stringify(aviso.mock.calls)).not.toContain(URL_SEM_BROKER);
  });
});
