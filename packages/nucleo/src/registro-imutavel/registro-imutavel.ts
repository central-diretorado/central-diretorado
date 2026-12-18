/**
 * Porta do armazenamento só de acréscimo do operador (ADR 0029 e 0032): a lista de pedidos atendidos e o registro de
 * exclusões. Fica fora dos bancos para sobreviver à restauração de um backup: depois de restaurar, a rotina lê daqui
 * o que foi eliminado depois da data do backup e elimina de novo (docs/guias/deploy.md).
 *
 * Cada registro é um objeto novo, que ninguém altera nem apaga antes do fim da retenção (no S3, Object Lock em modo
 * compliance). Só IDs, protocolo, tipo e datas: nunca nome ou contato.
 */

/** Coleções do registro. Cada uma é um prefixo próprio no armazenamento. */
export const COLECOES_DO_REGISTRO = ['pedidos-atendidos', 'exclusoes'] as const;
export type ColecaoDoRegistro = (typeof COLECOES_DO_REGISTRO)[number];

/** Conteúdo de um registro: valores simples, sem objeto aninhado (nada de texto livre copiado de um cadastro). */
export type ConteudoDoRegistro = Readonly<Record<string, string | number | boolean | null | readonly string[]>>;

export interface RegistroGravado {
  /** Identificador do objeto no armazenamento. */
  readonly chave: string;
  readonly gravadoEm: Date;
  readonly conteudo: ConteudoDoRegistro;
}

/**
 * Gravação que pode se repetir depois de uma falha (ADR 0032, registro de exclusões): a chave sai de `momento` e
 * `identificador`, fixos para o mesmo registro, e não da hora da chamada. A segunda gravação cai na mesma chave.
 */
export interface OpcoesDaGravacaoUnica {
  retencaoAte: Date;
  /** O momento do fato registrado (ex.: quando a pendência chegou): dá o dia e a ordem na chave. */
  momento: Date;
  /** Letras, números e hífen (ex.: `<protocolo>-<serviço>`). Vai na chave no lugar do UUID aleatório. */
  identificador: string;
}

export interface RegistroImutavel {
  /** Grava um registro novo, protegido até `retencaoAte`. Nunca sobrescreve: a chave é nova a cada chamada. */
  gravar(colecao: ColecaoDoRegistro, conteudo: ConteudoDoRegistro, opcoes: { retencaoAte: Date }): Promise<string>;
  /**
   * Grava o registro na chave fixa de `momento` e `identificador`. Se a chave já existe (a gravação anterior chegou ao
   * armazenamento, mas a transação de quem gravou caiu), não sobrescreve e devolve `repetido: true`.
   */
  gravarUmaVez(
    colecao: ColecaoDoRegistro,
    conteudo: ConteudoDoRegistro,
    opcoes: OpcoesDaGravacaoUnica,
  ): Promise<{ chave: string; repetido: boolean }>;
  /** Os registros da coleção gravados a partir de `desde`, em ordem de gravação (para a restauração de backup). */
  listar(colecao: ColecaoDoRegistro, desde: Date): AsyncIterable<RegistroGravado>;
  /**
   * Confere que o armazenamento recusa alteração e exclusão (versionamento e bloqueio ligados). O serviço que grava
   * chama na partida e não sobe se falhar, como na verificação de segurança do banco.
   */
  verificarBloqueio(): Promise<void>;
}

/** Erro do armazenamento, só com o código HTTP e o código do S3: a resposta pode trazer a chave e o bucket. */
export class ErroDoRegistroImutavel extends Error {
  constructor(
    mensagem: string,
    readonly status?: number,
    readonly codigo?: string,
    /** O armazenamento não respondeu (rede, tempo esgotado). */
    readonly semResposta = false,
  ) {
    super(mensagem);
    this.name = 'ErroDoRegistroImutavel';
  }

  /** Tende a passar sozinho: sem resposta, erro do armazenamento (5xx) ou limite de requisições (429). */
  get passageiro(): boolean {
    return this.semResposta || (this.status !== undefined && (this.status >= 500 || this.status === 429));
  }
}
