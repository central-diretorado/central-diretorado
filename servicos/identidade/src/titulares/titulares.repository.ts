import { Injectable } from '@nestjs/common';
import {
  type ExportarDadosDoTitularQueryValidada,
  type PedidoDeTitular,
  type PessoaNoRegistro,
  type SecaoExportada,
  SERVICOS_COM_DADOS_DE_TITULAR,
  type SituacaoDoPedido,
  TIPOS_DE_PEDIDO_QUE_ELIMINAM,
  type TipoDePedido,
} from '@central/contratos';
import type { ContextoDaRequisicao } from '@central/nucleo/acesso';
import { Banco, type Transacao } from '@central/nucleo/banco';
import { and, desc, eq, sql } from 'drizzle-orm';
import { invitation, member, session, user } from '../acesso/acesso.schema.js';
import { pedidoDeTitular } from './titulares.schema.js';

/** Quantos pedidos a lista traz: os mais recentes. Uma unidade recebe poucos por ano. */
export const LIMITE_DA_LISTA_DE_PEDIDOS = 200;

export type LinhaDoPedido = typeof pedidoDeTitular.$inferSelect;

export interface NovoPedido {
  protocolo: string;
  tipo: TipoDePedido;
  pessoa: PessoaNoRegistro;
  situacao: SituacaoDoPedido;
  prazoEm: string;
}

/** Seções da identidade na exportação, sempre as duas (vazias quando a conta não é desta unidade). */
function secoesDaConta(
  conta: SecaoExportada['registros'] = [],
  acessos: SecaoExportada['registros'] = [],
): SecaoExportada[] {
  return [
    { assunto: 'conta_de_acesso', registros: conta },
    { assunto: 'registro_de_acesso', registros: acessos },
  ];
}

/** O que a eliminação fez com a conta: apagada (só era desta unidade) ou só desligada desta unidade. */
export type EliminacaoDaConta = 'conta_apagada' | 'vinculo_removido';

@Injectable()
export class TitularesRepository {
  constructor(private readonly banco: Banco) {}

  /** Pedidos da unidade do contexto, do mais recente para o mais antigo. RLS e filtro por unidade. */
  listarPedidos(contexto: ContextoDaRequisicao): Promise<PedidoDeTitular[]> {
    return this.banco.naUnidade(contexto, async (tx) => {
      const linhas = await tx
        .select()
        .from(pedidoDeTitular)
        .where(eq(pedidoDeTitular.unidadeId, contexto.unidadeId))
        .orderBy(desc(pedidoDeTitular.recebidoEm))
        .limit(LIMITE_DA_LISTA_DE_PEDIDOS);
      return linhas.map(paraPedido);
    });
  }

  /** Grava o pedido. Unidade e autoria SEMPRE do contexto autenticado. Dentro de `naUnidade` (RLS). */
  async inserirPedido(tx: Transacao, contexto: ContextoDaRequisicao, novo: NovoPedido): Promise<LinhaDoPedido> {
    const [linha] = await tx
      .insert(pedidoDeTitular)
      .values({
        unidadeId: contexto.unidadeId,
        protocolo: novo.protocolo,
        tipo: novo.tipo,
        consultoraId: novo.pessoa.consultoraId,
        potencialId: novo.pessoa.potencialId,
        clienteId: novo.pessoa.clienteId,
        contaId: novo.pessoa.contaId,
        situacao: novo.situacao,
        prazoEm: novo.prazoEm,
        registradoPor: contexto.usuarioId,
      })
      .returning();
    if (!linha) throw new Error('Pedido de titular não gravado.');
    return linha;
  }

  /** O pedido desta unidade, travado até o fim da transação (para registrar a resposta). RLS e filtro por unidade. */
  async buscarParaAtualizar(tx: Transacao, unidadeId: string, id: string): Promise<LinhaDoPedido | undefined> {
    const [linha] = await tx
      .select()
      .from(pedidoDeTitular)
      .where(and(eq(pedidoDeTitular.id, id), eq(pedidoDeTitular.unidadeId, unidadeId)))
      .for('update');
    return linha;
  }

  /** Grava a resposta: só a situação, o dia e quem registrou (o GRANT de UPDATE da aplicação é só nessas colunas). */
  async gravarResposta(
    tx: Transacao,
    contexto: ContextoDaRequisicao,
    id: string,
    respondidoEm: string,
  ): Promise<LinhaDoPedido> {
    const [linha] = await tx
      .update(pedidoDeTitular)
      .set({ situacao: 'respondido', respondidoEm, respondidoPor: contexto.usuarioId })
      .where(and(eq(pedidoDeTitular.id, id), eq(pedidoDeTitular.unidadeId, contexto.unidadeId)))
      .returning();
    if (!linha) throw new Error('Resposta do pedido de titular não gravada.');
    return linha;
  }

  /**
   * Exportação da identidade (ADR 0032): a conta de acesso e o registro de acesso das sessões. Só a conta que é membro
   * desta unidade; senão, as duas seções vêm vazias, como um ID de outra unidade nos outros serviços.
   * - Sem a senha cifrada nem o token das sessões: não são dado a entregar e serviriam para entrar na conta.
   * - Sessões: todas, se a conta é só desta unidade; se também é de outra (outro controlador), só as que estão nesta
   *   unidade (`active_organization_id`).
   * A identidade não tem histórico de alterações: `historico` vem vazio.
   */
  exportar(contexto: ContextoDaRequisicao, pessoa: ExportarDadosDoTitularQueryValidada): Promise<SecaoExportada[]> {
    const contaId = pessoa.contaId;
    if (!contaId) return Promise.resolve(secoesDaConta());
    return this.banco.naUnidade(contexto, async (tx) => {
      const vinculos = await tx
        .select({ unidadeId: member.organizationId, papel: member.role, desde: member.createdAt })
        .from(member)
        .where(eq(member.userId, contaId));
      const vinculo = vinculos.find((v) => v.unidadeId === contexto.unidadeId);
      if (!vinculo) return secoesDaConta();
      const [conta] = await tx
        .select({
          id: user.id,
          nome: user.name,
          email: user.email,
          emailVerificado: user.emailVerified,
          criadoEm: user.createdAt,
          atualizadoEm: user.updatedAt,
        })
        .from(user)
        .where(eq(user.id, contaId));
      if (!conta) return secoesDaConta();
      const soDestaUnidade = vinculos.every((v) => v.unidadeId === contexto.unidadeId);
      const sessoes = await tx
        .select({
          id: session.id,
          enderecoIp: session.ipAddress,
          navegador: session.userAgent,
          inicio: session.createdAt,
          ultimaAtividade: session.updatedAt,
          expiraEm: session.expiresAt,
        })
        .from(session)
        .where(
          soDestaUnidade
            ? eq(session.userId, contaId)
            : and(eq(session.userId, contaId), eq(session.activeOrganizationId, contexto.unidadeId)),
        )
        .orderBy(desc(session.createdAt));
      return secoesDaConta(
        [
          {
            id: conta.id,
            dados: {
              nome: conta.nome,
              email: conta.email,
              emailVerificado: conta.emailVerificado,
              papelNaUnidade: vinculo.papel,
              naUnidadeDesde: vinculo.desde.toISOString(),
              criadoEm: conta.criadoEm.toISOString(),
              atualizadoEm: conta.atualizadoEm.toISOString(),
            },
            historico: [],
          },
        ],
        sessoes.map((s) => ({
          id: s.id,
          dados: {
            enderecoIp: s.enderecoIp,
            navegador: s.navegador,
            inicio: s.inicio.toISOString(),
            ultimaAtividade: s.ultimaAtividade.toISOString(),
            expiraEm: s.expiraEm.toISOString(),
          },
          historico: [],
        })),
      );
    });
  }

  /** A conta é membro desta unidade? Uma conta de fora não entra no pedido (não se apaga a conta de outra unidade). */
  async contaEhDaUnidade(tx: Transacao, unidadeId: string, contaId: string): Promise<boolean> {
    const [vinculo] = await tx
      .select({ id: member.id })
      .from(member)
      .where(and(eq(member.userId, contaId), eq(member.organizationId, unidadeId)))
      .limit(1);
    return vinculo !== undefined;
  }

  /**
   * Eliminação da conta na hora do pedido (ADR 0032, passo 1), na transação do pedido:
   * - apaga os convites desta unidade para o e-mail da conta;
   * - se a conta também é de outra unidade (outro controlador), só remove o vínculo com esta: o acesso cai na próxima
   *   requisição, porque o gateway troca a sessão por um token novo a cada uma;
   * - senão, copia o registro de acesso de cada sessão (Marco Civil, art. 15: ID da conta, IP e horários, sem nome nem
   *   e-mail) e apaga a conta. A cascata leva as sessões, as credenciais e o vínculo: o login e as sessões caem na hora
   *   (o cache de sessão no cookie está desligado).
   * As linhas da conta e dos vínculos ficam travadas até o fim da transação: um convite aceito ao mesmo tempo não
   * escapa da conferência.
   */
  async eliminarConta(tx: Transacao, unidadeId: string, pedidoId: string, contaId: string): Promise<EliminacaoDaConta> {
    const [conta] = await tx.select({ email: user.email }).from(user).where(eq(user.id, contaId)).for('update');
    if (!conta) throw new Error('Conta do pedido não encontrada na eliminação.');
    const vinculos = await tx
      .select({ unidadeId: member.organizationId })
      .from(member)
      .where(eq(member.userId, contaId))
      .for('update');

    await tx
      .delete(invitation)
      .where(and(eq(invitation.organizationId, unidadeId), sql`lower(${invitation.email}) = lower(${conta.email})`));

    if (vinculos.some((vinculo) => vinculo.unidadeId !== unidadeId)) {
      await tx.delete(member).where(and(eq(member.userId, contaId), eq(member.organizationId, unidadeId)));
      return 'vinculo_removido';
    }

    // Sessão expirada termina na expiração; a ativa termina agora, com a conta.
    await tx.execute(sql`
      insert into registro_de_acesso (unidade_id, pedido_id, conta_id, endereco_ip, inicio, ultima_atividade, fim)
      select ${unidadeId}, ${pedidoId}, s.user_id, s.ip_address, s.created_at, s.updated_at, least(s.expires_at, now())
      from session s
      where s.user_id = ${contaId}`);
    await tx.delete(user).where(eq(user.id, contaId));
    return 'conta_apagada';
  }
}

/**
 * A linha no formato do contrato. O andamento de cada serviço só existe nos pedidos que eliminam; enquanto um serviço
 * não conclui, ele aparece sem data e com contagens zeradas.
 */
export function paraPedido(linha: LinhaDoPedido): PedidoDeTitular {
  const tipo = linha.tipo as TipoDePedido;
  return {
    id: linha.id,
    protocolo: linha.protocolo,
    tipo,
    pessoa: {
      consultoraId: linha.consultoraId,
      potencialId: linha.potencialId,
      clienteId: linha.clienteId,
      contaId: linha.contaId,
    },
    situacao: linha.situacao as SituacaoDoPedido,
    recebidoEm: linha.recebidoEm.toISOString(),
    prazoEm: linha.prazoEm,
    registradoPor: linha.registradoPor,
    andamento: TIPOS_DE_PEDIDO_QUE_ELIMINAM.includes(tipo)
      ? SERVICOS_COM_DADOS_DE_TITULAR.map((servico) => ({ servico, concluidoEm: null, anonimizados: 0, apagados: 0 }))
      : [],
    respondidoEm: linha.respondidoEm,
    respondidoPor: linha.respondidoPor,
  };
}
