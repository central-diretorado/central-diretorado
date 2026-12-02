/**
 * Serviços simulados para testar o gateway isoladamente: servidores HTTP mínimos (node:http) que
 * registram o que receberam e respondem o que o teste mandar.
 */
import { createServer, type IncomingHttpHeaders, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface RequisicaoRecebida {
  metodo: string;
  url: string;
  cabecalhos: IncomingHttpHeaders;
  corpo: string;
}

export type Responder = (requisicao: RequisicaoRecebida, resposta: ServerResponse) => void;

export interface ServicoSimulado {
  url: string;
  recebidas: RequisicaoRecebida[];
  responder: Responder;
  fechar(): Promise<void>;
}

export async function subirServicoSimulado(responderPadrao: Responder): Promise<ServicoSimulado> {
  const simulado: Partial<ServicoSimulado> & { recebidas: RequisicaoRecebida[] } = {
    recebidas: [],
    responder: responderPadrao,
  };
  const servidor: Server = createServer((req, res) => {
    let corpo = '';
    req.on('data', (parte: Buffer) => (corpo += parte.toString()));
    req.on('end', () => {
      const recebida = { metodo: req.method ?? '', url: req.url ?? '', cabecalhos: req.headers, corpo };
      simulado.recebidas.push(recebida);
      simulado.responder!(recebida, res);
    });
  });
  await new Promise<void>((pronto) => servidor.listen(0, '127.0.0.1', pronto));
  const { port } = servidor.address() as AddressInfo;
  simulado.url = `http://127.0.0.1:${port}`;
  simulado.fechar = () => new Promise<void>((fim) => servidor.close(() => fim()));
  return simulado as ServicoSimulado;
}

export function responderJson(
  status: number,
  corpo: unknown,
  extras: Record<string, string | string[]> = {},
): Responder {
  return (_req, res) => {
    res.writeHead(status, { 'content-type': 'application/json', ...extras });
    res.end(JSON.stringify(corpo));
  };
}
