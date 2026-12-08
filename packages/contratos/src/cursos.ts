/**
 * Contrato da UNIVERSIDADE MK (tela 09): catálogo de cursos da unidade e o registro de cada curso por consultora.
 * Regras e decisões: docs/servicos/desenvolvimento.md e docs/adr/0026-universidade-mk-no-servico-de-desenvolvimento.md.
 *
 * - O catálogo é da unidade. Os 7 cursos oficiais do PDF, com a categoria confirmada pela diretora em
 *   05/12/2026, só entram quando a unidade pede (POST /api/cursos/oficiais): nada é presumido.
 * - "Sem registro" é o padrão: toda consultora tem todos os cursos do catálogo sem que nada seja gravado. O
 *   registro só existe depois que alguém marca o status de um curso para uma consultora.
 * - A consultora é guardada só pelo ID (ADR 0021). O nome vem da equipe, na tela.
 */
import { z } from './zod.js';
import { idSchema, idsQuerySchema } from './comum.js';
import { textoOpcional } from './consultoras.js';

/** Categorias confirmadas pela diretora em 05/12/2026. Categoria nova é decisão do negócio (pendências). */
export const CATEGORIAS_DE_CURSO = ['negocio', 'produtos', 'carreira', 'digital', 'lideranca', 'inicio'] as const;
export type CategoriaDeCurso = (typeof CATEGORIAS_DE_CURSO)[number];
export const ROTULOS_DAS_CATEGORIAS: Readonly<Record<CategoriaDeCurso, string>> = {
  negocio: 'Negócio',
  produtos: 'Produtos',
  carreira: 'Carreira',
  digital: 'Digital',
  lideranca: 'Liderança',
  inicio: 'Início',
};

/** Os 7 cursos oficiais do PDF, na ordem dele, com a categoria confirmada pela diretora em 05/12/2026. */
export const CURSOS_OFICIAIS: ReadonlyArray<{ titulo: string; categoria: CategoriaDeCurso }> = [
  { titulo: 'Reforma Tributária: como preparar o seu Negócio Independente', categoria: 'negocio' },
  { titulo: 'Especialista na Nova Base TimeWise 3D®', categoria: 'produtos' },
  { titulo: 'Conhecimento que Vende: Experiência e Produtos Mary Kay', categoria: 'produtos' },
  { titulo: 'Carreira Mary Kay: de Consultora à Líder', categoria: 'carreira' },
  { titulo: 'Elite Digital Mary Kay', categoria: 'digital' },
  { titulo: 'Iniciadoras: A Arte de Iniciar e Acompanhar', categoria: 'lideranca' },
  { titulo: 'Novas Consultoras: Minha Jornada como Consultora Mary Kay', categoria: 'inicio' },
];

/**
 * Limite de cursos por unidade, arquivados inclusive. O catálogo tem 7 cursos oficiais e "permite novos" (PDF);
 * o limite deixa todas as listas da Universidade MK com tamanho conhecido, sem paginação.
 */
export const MAXIMO_DE_CURSOS_POR_UNIDADE = 100;

/** Status do PDF. "Sem registro" é também o de quem nunca teve o curso marcado. */
export const STATUS_DO_CURSO = ['sem_registro', 'nao_realizado', 'concluido'] as const;
export type StatusDoCurso = (typeof STATUS_DO_CURSO)[number];
export const ROTULOS_DOS_STATUS_DO_CURSO: Readonly<Record<StatusDoCurso, string>> = {
  sem_registro: 'Sem registro',
  nao_realizado: 'Não realizado',
  concluido: 'Concluído',
};

const campos = {
  titulo: z.string().trim().min(2, 'Informe o título.').max(200),
  categoria: z.enum(CATEGORIAS_DE_CURSO, { error: 'Categoria inválida.' }),
};

export const criarCursoSchema = z.strictObject(campos);
export type CriarCurso = z.input<typeof criarCursoSchema>;
export type CriarCursoValidado = z.output<typeof criarCursoSchema>;

export const atualizarCursoSchema = z
  .strictObject(campos)
  .partial()
  .refine((dados) => Object.keys(dados).length > 0, 'Envie ao menos um campo para alterar.');
export type AtualizarCurso = z.input<typeof atualizarCursoSchema>;
export type AtualizarCursoValidado = z.output<typeof atualizarCursoSchema>;

export const listarCursosQuerySchema = z.strictObject({
  /** "ativos" (padrão) esconde os arquivados. */
  situacao: z.enum(['ativos', 'arquivados', 'todos']).default('ativos'),
  categoria: z.enum(CATEGORIAS_DE_CURSO).optional(),
  busca: z.string().trim().max(100).optional(),
});
export type ListarCursosQuery = z.input<typeof listarCursosQuerySchema>;
export type ListarCursosQueryValidada = z.output<typeof listarCursosQuerySchema>;

export const cursoSchema = z.object({
  id: z.uuid(),
  titulo: z.string(),
  categoria: z.enum(CATEGORIAS_DE_CURSO),
  arquivadoEm: z.string().nullable(),
  /**
   * Registros do curso por status, de todas as consultoras com registro (arquivadas inclusive: este serviço não
   * sabe quem está arquivada, ADR 0021). Quem não tem registro está "sem registro" e não entra na conta.
   */
  concluidos: z.number().int(),
  naoRealizados: z.number().int(),
  criadoEm: z.string(),
  atualizadoEm: z.string(),
});
export type Curso = z.infer<typeof cursoSchema>;

export const inclusaoDosCursosOficiaisSchema = z.object({
  /** Os cursos oficiais que faltavam e foram incluídos agora (vazio se a unidade já tinha todos). */
  incluidos: z.array(cursoSchema),
});
export type InclusaoDosCursosOficiais = z.infer<typeof inclusaoDosCursosOficiaisSchema>;

/**
 * Marca o status de um curso para uma consultora. Concluído leva o dia da conclusão (sem dia, vale hoje no fuso
 * da unidade; no futuro, não). Os outros status não têm dia.
 */
export const registrarCursoSchema = z
  .strictObject({
    status: z.enum(STATUS_DO_CURSO, { error: 'Status inválido.' }),
    concluidoEm: z.iso.date('Data inválida.').optional(),
    observacoes: textoOpcional(1000),
  })
  .refine((dados) => dados.concluidoEm === undefined || dados.status === 'concluido', {
    message: 'Só o curso concluído tem data de conclusão.',
    path: ['concluidoEm'],
  });
export type RegistrarCurso = z.input<typeof registrarCursoSchema>;
export type RegistrarCursoValidado = z.output<typeof registrarCursoSchema>;

/** Registros de um curso para estas consultoras (até 100: as de uma página da lista da equipe). */
export const listarRegistrosDoCursoQuerySchema = z.strictObject({ consultoraIds: idsQuerySchema });
export type ListarRegistrosDoCursoQuery = z.input<typeof listarRegistrosDoCursoQuerySchema>;

/** Registros de uma consultora em todos os cursos (no máximo um por curso). */
export const listarRegistrosDaConsultoraQuerySchema = z.strictObject({ consultoraId: idSchema });
export type ListarRegistrosDaConsultoraQuery = z.input<typeof listarRegistrosDaConsultoraQuerySchema>;

export const registroDeCursoSchema = z.object({
  id: z.uuid(),
  cursoId: z.uuid(),
  consultoraId: z.uuid(),
  status: z.enum(STATUS_DO_CURSO),
  concluidoEm: z.string().nullable(),
  observacoes: z.string().nullable(),
  atualizadoEm: z.string(),
});
export type RegistroDeCurso = z.infer<typeof registroDeCursoSchema>;

export const resumoDosCursosSchema = z.object({
  cursosAtivos: z.number().int(),
  /** O indicador "cursos concluídos" do painel: conclusões com data no mês corrente, no fuso da unidade. */
  concluidosNoMes: z.number().int(),
});
export type ResumoDosCursos = z.infer<typeof resumoDosCursosSchema>;
