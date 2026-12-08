/**
 * Porta de entrada de /api/*: escolhe a rota na tabela, obtém o token de contexto quando a rota é
 * protegida e encaminha ao serviço. A ordem das verificações está em docs/arquitetura/seguranca-entre-servicos.md.
 */
import { All, Controller, Inject, Logger, Req, Res } from '@nestjs/common';
import type { Problema } from '@central/contratos';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AMBIENTE, type Ambiente } from '../ambiente.js';
import {
  CABECALHO_DA_CHAVE_DO_GATEWAY,
  CABECALHO_IP_DO_CLIENTE,
  CaminhoInvalido,
  encaminhar,
  normalizarCaminho,
  problemaDeIndisponibilidade,
} from './encaminhador.js';
import { type Destino, encontrarRota } from './rotas.js';

const METODOS_ACEITOS = new Set(['GET', 'POST', 'PATCH', 'PUT', 'DELETE']);

function problema(requisicaoId: string, status: number, titulo: string, codigo: string, detalhe: string): Problema {
  return { type: 'about:blank', title: titulo, status, detail: detalhe, codigo, requisicaoId };
}

@Controller()
export class GatewayController {
  private readonly logger = new Logger('Gateway');
  /** Endereço interno de cada destino. O tipo exige todos: um destino novo sem endereço não compila. */
  private readonly enderecos: Readonly<Record<Destino, string>>;

  constructor(@Inject(AMBIENTE) private readonly ambiente: Ambiente) {
    this.enderecos = {
      identidade: ambiente.IDENTIDADE_URL,
      equipe: ambiente.EQUIPE_URL,
      execucao: ambiente.EXECUCAO_URL,
      desenvolvimento: ambiente.DESENVOLVIMENTO_URL,
    };
  }

  @All('*')
  async atender(@Req() requisicao: FastifyRequest, @Res() resposta: FastifyReply): Promise<void> {
    const responderProblema = (p: Problema) =>
      resposta.status(p.status).header('content-type', 'application/problem+json; charset=utf-8').send(p);

    if (!METODOS_ACEITOS.has(requisicao.method)) {
      await responderProblema(
        problema(requisicao.id, 405, 'Método não permitido', 'METODO_NAO_PERMITIDO', 'Método não permitido.'),
      );
      return;
    }

    let caminho: string;
    let consulta: string;
    try {
      ({ caminho, consulta } = normalizarCaminho(requisicao.url));
    } catch (erro) {
      if (!(erro instanceof CaminhoInvalido)) throw erro;
      await responderProblema(
        problema(requisicao.id, 400, 'Requisição inválida', 'CAMINHO_INVALIDO', 'Endereço inválido.'),
      );
      return;
    }

    const rota = encontrarRota(caminho);
    if (!rota) {
      await responderProblema(
        problema(requisicao.id, 404, 'Não encontrado', 'NAO_ENCONTRADO', 'Recurso não encontrado.'),
      );
      return;
    }

    const destino = this.enderecos[rota.destino];
    const extras: Record<string, string> = {};

    if (rota.destino === 'identidade') {
      extras[CABECALHO_DA_CHAVE_DO_GATEWAY] = this.ambiente.CHAVE_DO_GATEWAY;
    }

    if (rota.modo === 'protegida') {
      const resultado = await this.obterTokenDeContexto(requisicao);
      if ('falha' in resultado) {
        await responderProblema(resultado.falha);
        return;
      }
      extras['authorization'] = `Bearer ${resultado.token}`;
    }

    await encaminhar(requisicao, resposta, {
      destino,
      caminho,
      consulta,
      modo: rota.modo,
      extras,
      tempoLimiteMs: this.ambiente.TEMPO_LIMITE_DOS_SERVICOS_MS,
    });
  }

  /** Troca o cookie de sessão por um token de contexto na identidade. Sem cookie, nem chama. */
  private async obterTokenDeContexto(requisicao: FastifyRequest): Promise<{ token: string } | { falha: Problema }> {
    const cookie = requisicao.headers.cookie;
    if (!cookie) {
      return {
        falha: problema(requisicao.id, 401, 'Não autenticado', 'NAO_AUTENTICADO', 'Entre na sua conta para continuar.'),
      };
    }
    try {
      const respostaDaIdentidade = await fetch(new URL('/interno/contexto', this.ambiente.IDENTIDADE_URL), {
        method: 'POST',
        headers: {
          cookie,
          [CABECALHO_DA_CHAVE_DO_GATEWAY]: this.ambiente.CHAVE_DO_GATEWAY,
          [CABECALHO_IP_DO_CLIENTE]: requisicao.ip,
          'x-request-id': requisicao.id,
          accept: 'application/json',
        },
        signal: AbortSignal.timeout(this.ambiente.TEMPO_LIMITE_DOS_SERVICOS_MS),
      });
      const corpo = (await respostaDaIdentidade.json().catch(() => ({}))) as Partial<Problema> & { token?: string };
      if (respostaDaIdentidade.ok && corpo.token) return { token: corpo.token };
      if (respostaDaIdentidade.status === 401 || respostaDaIdentidade.status === 403) {
        // Repassa a decisão da identidade (NAO_AUTENTICADO, UNIDADE_NAO_SELECIONADA, SEM_ACESSO_A_UNIDADE).
        return {
          falha: problema(
            requisicao.id,
            respostaDaIdentidade.status,
            respostaDaIdentidade.status === 401 ? 'Não autenticado' : 'Acesso negado',
            corpo.codigo ?? (respostaDaIdentidade.status === 401 ? 'NAO_AUTENTICADO' : 'ACESSO_NEGADO'),
            corpo.detail ?? 'Acesso negado.',
          ),
        };
      }
      this.logger.error('Identidade respondeu de forma inesperada na troca de contexto', {
        requisicaoId: requisicao.id,
        status: respostaDaIdentidade.status,
      });
      return { falha: problemaDeIndisponibilidade(requisicao.id, 503) };
    } catch {
      this.logger.error('Identidade indisponível na troca de contexto', { requisicaoId: requisicao.id });
      return { falha: problemaDeIndisponibilidade(requisicao.id, 503) };
    }
  }
}
