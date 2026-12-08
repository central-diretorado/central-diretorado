/**
 * Regras das Metas (docs/servicos/desenvolvimento.md e ADR 0027).
 *
 * - Mês sem nada gravado volta vazio ("sem meta"), sem 404.
 * - As metas e os pontos do mês podem ser gravados no passado, no presente e no futuro (planejamento), mas pontos
 *   REALIZADOS só até o mês atual.
 * - Fechar grava o realizado confirmado (inícios, ativas, A3 e pontos). Sem `pontos` no corpo, os pontos já
 *   digitados ficam; `pontos: null` apaga. Mês fechado é somente leitura (409 `MES_FECHADO`): para mudar, reabra.
 *   Mês futuro não fecha (422 `MES_NO_FUTURO`).
 * - Marcos: critério em texto, data-alvo e dia em que foi alcançado (nunca no futuro). Nome único na unidade, no
 *   máximo MAXIMO_DE_MARCOS_POR_UNIDADE, arquivados inclusive. Arquivado é somente leitura.
 * - O sistema não calcula elegibilidade oficial (critério de aceite do PDF): os critérios de carreira ainda não foram
 *   confirmados no regulamento.
 */
import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import {
  hojeNoFuso,
  MAXIMO_DE_MARCOS_POR_UNIDADE,
  MAXIMO_DE_MESES_NO_HISTORICO,
  mesDeMetasVazio,
  mesDoDia,
  somarMeses,
  type AtualizarMarcoValidado,
  type CriarMarcoValidado,
  type FecharMesValidado,
  type GravarMesDeMetasValidado,
  type ListarMarcosQueryValidada,
  type ListarMesesDeMetasQueryValidada,
  type Marco,
  type MesDeMetas,
} from '@central/contratos';
import type { ContextoDaUnidade, Transacao } from '@central/nucleo/banco';
import { erroDeValidacao, extrairErroDoBanco, SQLSTATE } from '@central/nucleo/erros';
import { MetasRepository } from './metas.repository.js';

const mesFechado = () =>
  new ConflictException({
    codigo: 'MES_FECHADO',
    message: 'Este mês está fechado. Reabra o mês para alterá-lo.',
  });

const mesNoFuturo = (campo: string, mensagem: string) =>
  new UnprocessableEntityException({
    codigo: 'MES_NO_FUTURO',
    message: mensagem,
    erros: [{ campo, mensagem: 'Use o mês atual ou um mês passado.' }],
  });

const marcoNaoEncontrado = () =>
  new NotFoundException({ codigo: 'MARCO_NAO_ENCONTRADO', message: 'Marco não encontrado.' });

const marcoArquivado = () =>
  new ConflictException({
    codigo: 'MARCO_ARQUIVADO',
    message: 'Este marco está arquivado. Desarquive para alterá-lo.',
  });

const limiteDeMarcos = () =>
  new ConflictException({
    codigo: 'LIMITE_DE_MARCOS',
    message: `A unidade pode ter no máximo ${MAXIMO_DE_MARCOS_POR_UNIDADE} marcos, arquivados inclusive.`,
  });

/** Traduz a violação do nome único do marco para uma mensagem útil (sem expor dados nem SQL). */
function traduzirErroDoMarco(erro: unknown): never {
  const erroDoBanco = extrairErroDoBanco(erro);
  if (erroDoBanco?.codigo === SQLSTATE.VIOLACAO_DE_UNICIDADE && erroDoBanco.restricao === 'marco_nome_un') {
    throw new ConflictException({
      codigo: 'MARCO_DUPLICADO',
      message: 'Já existe um marco com este nome nesta unidade (veja também os arquivados).',
    });
  }
  throw erro;
}

/** Dia alcançado no futuro não vale (datas AAAA-MM-DD comparam certo como texto). */
function recusarAlcanceNoFuturo(alcancadoEm: string | null | undefined): void {
  if (alcancadoEm && alcancadoEm > hojeNoFuso()) {
    throw new UnprocessableEntityException({
      codigo: 'DATA_NO_FUTURO',
      message: 'O marco não pode ter sido alcançado no futuro.',
      erros: [{ campo: 'alcancadoEm', mensagem: 'Use a data de hoje ou uma data passada.' }],
    });
  }
}

@Injectable()
export class MetasService {
  constructor(private readonly repositorio: MetasRepository) {}

  /** Histórico: sem intervalo, os 12 meses até o atual. Só os meses com algo gravado. */
  historico(contexto: ContextoDaUnidade, filtros: ListarMesesDeMetasQueryValidada): Promise<MesDeMetas[]> {
    const ate = filtros.ate ?? (filtros.de ? somarMeses(filtros.de, 11) : mesDoDia(hojeNoFuso()));
    const de = filtros.de ?? somarMeses(ate, -11);
    if (somarMeses(de, MAXIMO_DE_MESES_NO_HISTORICO - 1) < ate) {
      throw erroDeValidacao([{ message: `Escolha no máximo ${MAXIMO_DE_MESES_NO_HISTORICO} meses.`, path: ['de'] }]);
    }
    return this.repositorio.naUnidade(contexto, (tx) => this.repositorio.listarMeses(tx, contexto, de, ate));
  }

  async buscarMes(contexto: ContextoDaUnidade, mes: string): Promise<MesDeMetas> {
    const gravado = await this.repositorio.naUnidade(contexto, (tx) => this.repositorio.buscarMes(tx, contexto, mes));
    return gravado ?? mesDeMetasVazio(mes);
  }

  gravarMes(contexto: ContextoDaUnidade, mes: string, dados: GravarMesDeMetasValidado): Promise<MesDeMetas> {
    const pontos = dados.pontos ?? null;
    if (pontos !== null && mes > mesDoDia(hojeNoFuso())) {
      throw mesNoFuturo('pontos', 'Os pontos realizados só podem ser informados no mês atual ou num mês passado.');
    }
    return this.repositorio.naUnidade(contexto, async (tx) => {
      const gravado = await this.repositorio.gravarMes(tx, contexto, mes, {
        metaPontos: dados.metaPontos ?? null,
        metaInicios: dados.metaInicios ?? null,
        metaAtivas: dados.metaAtivas ?? null,
        metaA3: dados.metaA3 ?? null,
        pontos,
        observacoes: dados.observacoes ?? null,
      });
      if (!gravado) throw mesFechado();
      return gravado;
    });
  }

  fecharMes(contexto: ContextoDaUnidade, mes: string, dados: FecharMesValidado): Promise<MesDeMetas> {
    if (mes > mesDoDia(hojeNoFuso())) {
      throw mesNoFuturo('mes', 'Só dá para fechar o mês atual ou um mês passado.');
    }
    return this.repositorio.naUnidade(contexto, async (tx) => {
      const fechado = await this.repositorio.fecharMes(tx, contexto, mes, {
        inicios: dados.inicios,
        ativas: dados.ativas,
        a3: dados.a3,
        // Ausente continua ausente: o fechamento não apaga os pontos já digitados.
        pontos: dados.pontos,
      });
      if (!fechado) throw mesFechado();
      return fechado;
    });
  }

  /** Reabre o mês. Idempotente: reabrir um mês aberto (ou sem nada gravado) devolve o mês como está. */
  reabrirMes(contexto: ContextoDaUnidade, mes: string): Promise<MesDeMetas> {
    return this.repositorio.naUnidade(contexto, async (tx) => {
      const reaberto = await this.repositorio.reabrirMes(tx, contexto, mes);
      if (reaberto) return reaberto;
      return (await this.repositorio.buscarMes(tx, contexto, mes)) ?? mesDeMetasVazio(mes);
    });
  }

  listarMarcos(contexto: ContextoDaUnidade, filtros: ListarMarcosQueryValidada): Promise<Marco[]> {
    return this.repositorio.naUnidade(contexto, (tx) => this.repositorio.listarMarcos(tx, contexto, filtros));
  }

  async buscarMarco(contexto: ContextoDaUnidade, id: string): Promise<Marco> {
    // Marco de outra unidade é invisível (RLS): 404, igual a um ID inexistente.
    const encontrado = await this.repositorio.naUnidade(contexto, (tx) =>
      this.repositorio.buscarMarco(tx, contexto, id),
    );
    if (!encontrado) throw marcoNaoEncontrado();
    return encontrado;
  }

  criarMarco(contexto: ContextoDaUnidade, dados: CriarMarcoValidado): Promise<Marco> {
    recusarAlcanceNoFuturo(dados.alcancadoEm);
    return this.repositorio
      .naUnidade(contexto, async (tx) => {
        await this.repositorio.travarMarcos(tx, contexto);
        if ((await this.repositorio.contarMarcos(tx, contexto)) >= MAXIMO_DE_MARCOS_POR_UNIDADE) {
          throw limiteDeMarcos();
        }
        return this.repositorio.inserirMarco(tx, contexto, {
          nome: dados.nome,
          criterio: dados.criterio ?? null,
          dataAlvo: dados.dataAlvo ?? null,
          alcancadoEm: dados.alcancadoEm ?? null,
          observacoes: dados.observacoes ?? null,
        });
      })
      .catch(traduzirErroDoMarco);
  }

  atualizarMarco(contexto: ContextoDaUnidade, id: string, dados: AtualizarMarcoValidado): Promise<Marco> {
    recusarAlcanceNoFuturo(dados.alcancadoEm);
    return this.repositorio
      .naUnidade(contexto, async (tx) => {
        await this.bloquearMarcoAtivo(tx, contexto, id);
        const atualizado = await this.repositorio.atualizarMarco(tx, contexto, id, dados);
        if (!atualizado) throw marcoNaoEncontrado();
        return atualizado;
      })
      .catch(traduzirErroDoMarco);
  }

  /** Arquivar tira o marco da lista e preserva o que foi registrado. Idempotente. */
  arquivarMarco(contexto: ContextoDaUnidade, id: string): Promise<Marco> {
    return this.alternarArquivamento(contexto, id, true);
  }

  desarquivarMarco(contexto: ContextoDaUnidade, id: string): Promise<Marco> {
    return this.alternarArquivamento(contexto, id, false);
  }

  private alternarArquivamento(contexto: ContextoDaUnidade, id: string, arquivar: boolean): Promise<Marco> {
    return this.repositorio.naUnidade(contexto, async (tx) => {
      const atual = await this.repositorio.bloquearMarco(tx, contexto, id);
      if (!atual) throw marcoNaoEncontrado();
      const resultado =
        atual.arquivado === arquivar
          ? await this.repositorio.buscarMarco(tx, contexto, id)
          : await this.repositorio.atualizarMarco(tx, contexto, id, { arquivadoEm: arquivar ? new Date() : null });
      if (!resultado) throw marcoNaoEncontrado();
      return resultado;
    });
  }

  private async bloquearMarcoAtivo(tx: Transacao, contexto: ContextoDaUnidade, id: string): Promise<void> {
    const atual = await this.repositorio.bloquearMarco(tx, contexto, id);
    if (!atual) throw marcoNaoEncontrado();
    if (atual.arquivado) throw marcoArquivado();
  }
}
