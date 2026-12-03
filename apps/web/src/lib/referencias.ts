/**
 * Referências a outros serviços nas telas da execução (tarefas e agenda), lidas no SERVIDOR do Next.
 *
 * A tarefa e o compromisso guardam o responsável e o vínculo só pelo ID (ADR 0021). O nome vem do serviço
 * dono do dado e sempre com a sessão de quem está vendo: a identidade dá as pessoas da unidade; a equipe, as
 * consultoras e os potenciais. Um ID que não é da unidade simplesmente não ganha nome (RLS na equipe; na
 * identidade, só os membros da unidade ativa).
 *
 * Se a equipe estiver fora do ar, essas telas abrem mesmo assim, com um aviso no lugar dos nomes
 * (ADR 0021): a execução não depende dela, e a web também não deve depender.
 */
import 'server-only';
import {
  TAMANHO_MAXIMO_DE_PAGINA,
  TIPOS_DE_VINCULO,
  type Consultora,
  type Pagina,
  type Potencial,
  type TipoDeVinculo,
  type Vinculo,
} from '@central/contratos';
import { buscarNaApi, buscarNaApiSeDisponivel } from './api-servidor';
import type { SessaoDaCentral } from './sessao';

export interface Opcao {
  id: string;
  nome: string;
}

export interface OpcoesDeVinculo {
  consultoras: Opcao[];
  potenciais: Opcao[];
}

interface Membro {
  user: { id: string; name: string };
}

const porNome = (a: Opcao, b: Opcao) => a.nome.localeCompare(b.nome, 'pt-BR');

/** Chave de um vínculo nos mapas de nomes e no campo do formulário: "consultora:<id>". */
export function chaveDoVinculo(vinculo: Vinculo): string {
  return `${vinculo.tipo}:${vinculo.id}`;
}

/** Lê a chave "tipo:id" vinda de URL ou formulário. Formato inesperado vira `null` (a API valida de novo). */
export function lerChaveDoVinculo(chave: string | undefined): Vinculo | null {
  const [tipo, id, ...resto] = (chave ?? '').split(':');
  if (resto.length > 0 || !id || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  return (TIPOS_DE_VINCULO as readonly string[]).includes(tipo ?? '') ? { tipo: tipo as TipoDeVinculo, id } : null;
}

const VINCULO_SEM_NOME: Readonly<Record<TipoDeVinculo, string>> = {
  consultora: 'Consultora não encontrada',
  potencial: 'Potencial não encontrado',
};

/** No lugar do nome quando o serviço dono não respondeu: o registro existe, só não deu para buscar agora. */
export const NOME_INDISPONIVEL = 'Nome indisponível no momento';

/** Nome do vínculo para a tela. Sem nome (ex.: ID de outra unidade), um aviso no lugar. */
export function nomeDoVinculo(vinculo: Vinculo, nomes: ReadonlyMap<string, string> | null | undefined): string {
  return nomes?.get(chaveDoVinculo(vinculo)) ?? VINCULO_SEM_NOME[vinculo.tipo];
}

/** Nome do responsável para a tela, a partir das pessoas da unidade. */
export function nomeDoResponsavel(id: string | null, pessoas: readonly Opcao[]): string {
  if (!id) return 'Sem responsável';
  return pessoas.find((pessoa) => pessoa.id === id)?.nome ?? 'Pessoa sem acesso à unidade';
}

/** Página do vínculo na web. */
export function enderecoDoVinculo(vinculo: Vinculo): string {
  return vinculo.tipo === 'consultora' ? `/consultoras/${vinculo.id}` : `/potenciais/${vinculo.id}`;
}

/** Pessoas com acesso à unidade, para escolher e mostrar o responsável. */
export async function pessoasDaUnidade(sessao: SessaoDaCentral): Promise<Opcao[]> {
  if (!sessao.pode({ equipe: ['ler'] })) return [{ id: sessao.usuario.id, nome: sessao.usuario.nome }];
  const unidade = encodeURIComponent(sessao.unidade.id);
  const { members } = await buscarNaApi<{ members: Membro[] }>(
    `/api/auth/organization/list-members?organizationId=${unidade}&limit=200`,
  );
  return members.map(({ user }) => ({ id: user.id, nome: user.name })).sort(porNome);
}

/**
 * Nomes dos vínculos (chave "tipo:id" → nome), com no máximo uma chamada por tipo, de até 100 IDs. ID que a
 * equipe não devolveu fica sem nome (a tela mostra "não encontrada"). Ganham o aviso de nome indisponível os
 * IDs de um tipo cuja busca falhou e os que passaram dos 100 (ex.: uma semana cheia da agenda): estes não
 * foram pedidos, e "não encontrada" seria falso.
 */
export async function nomesDosVinculos(
  sessao: SessaoDaCentral,
  vinculos: readonly Vinculo[],
): Promise<Map<string, string>> {
  const ids = (tipo: TipoDeVinculo) => [...new Set(vinculos.filter((v) => v.tipo === tipo).map((v) => v.id))];
  const lote = (todos: readonly string[]) => todos.slice(0, TAMANHO_MAXIMO_DE_PAGINA).join(',');
  const consultoras = ids('consultora');
  const potenciais = ids('potencial');
  // `undefined`: não buscou (sem IDs ou sem permissão); `null`: a equipe falhou.
  const [deConsultoras, dePotenciais] = await Promise.all([
    consultoras.length > 0 && sessao.pode({ consultora: ['ler'] })
      ? buscarNaApiSeDisponivel<Pagina<Consultora>>(
          `/api/consultoras?situacao=todas&tamanhoPagina=${TAMANHO_MAXIMO_DE_PAGINA}&ids=${lote(consultoras)}`,
        )
      : undefined,
    potenciais.length > 0 && sessao.pode({ potencial: ['ler'] })
      ? buscarNaApiSeDisponivel<Pagina<Potencial>>(
          `/api/potenciais?etapa=todas&tamanhoPagina=${TAMANHO_MAXIMO_DE_PAGINA}&ids=${lote(potenciais)}`,
        )
      : undefined,
  ]);
  const nomes = new Map<string, string>();
  const anotar = (tipo: TipoDeVinculo, todos: readonly string[], pagina: Pagina<Opcao> | null | undefined) => {
    if (pagina === undefined) return;
    todos.forEach((id, posicao) => {
      const nome =
        pagina === null || posicao >= TAMANHO_MAXIMO_DE_PAGINA
          ? NOME_INDISPONIVEL
          : pagina.itens.find((item) => item.id === id)?.nome;
      if (nome !== undefined) nomes.set(chaveDoVinculo({ tipo, id }), nome);
    });
  };
  anotar('consultora', consultoras, deConsultoras);
  anotar('potencial', potenciais, dePotenciais);
  return nomes;
}

/** Vínculos dos itens de uma lista (tarefas, compromissos), para buscar os nomes de uma vez. */
export function vinculosDas(itens: readonly { vinculo: Vinculo | null }[]): Vinculo[] {
  return itens.flatMap((item) => (item.vinculo ? [item.vinculo] : []));
}

/**
 * Opções do campo "Vínculo": consultoras ativas e potenciais em andamento (até 100 de cada, em ordem
 * alfabética). Se a equipe falhar, a lista vem vazia e o formulário continua funcionando.
 *
 * O vínculo atual entra sempre, mesmo arquivado, fora das 100 ou sem nome: se ficasse fora das opções, o
 * campo cairia em "Sem vínculo" e salvar apagaria o vínculo sem ninguém pedir.
 */
export async function opcoesDeVinculo(sessao: SessaoDaCentral, atual: Vinculo | null): Promise<OpcoesDeVinculo> {
  const [ativas, emAndamento, nomeDoAtual] = await Promise.all([
    sessao.pode({ consultora: ['ler'] })
      ? buscarNaApiSeDisponivel<Pagina<Consultora>>(
          `/api/consultoras?situacao=ativas&tamanhoPagina=${TAMANHO_MAXIMO_DE_PAGINA}`,
        )
      : null,
    sessao.pode({ potencial: ['ler'] })
      ? buscarNaApiSeDisponivel<Pagina<Potencial>>(
          `/api/potenciais?etapa=em_andamento&tamanhoPagina=${TAMANHO_MAXIMO_DE_PAGINA}`,
        )
      : null,
    atual ? nomesDosVinculos(sessao, [atual]) : null,
  ]);
  const opcoes: OpcoesDeVinculo = {
    consultoras: (ativas?.itens ?? []).map(({ id, nome }) => ({ id, nome })),
    potenciais: (emAndamento?.itens ?? []).map(({ id, nome }) => ({ id, nome })),
  };
  if (atual) {
    const lista = atual.tipo === 'consultora' ? opcoes.consultoras : opcoes.potenciais;
    if (!lista.some((opcao) => opcao.id === atual.id)) {
      lista.push({ id: atual.id, nome: nomeDoVinculo(atual, nomeDoAtual) });
    }
  }
  opcoes.consultoras.sort(porNome);
  opcoes.potenciais.sort(porNome);
  return opcoes;
}
