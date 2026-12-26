// O `z` configurado do projeto (português, sem compilação). Use este, nunca 'zod' direto: ver zod.ts.
export { z } from './zod.js';
export * from './comum.js';
export * from './consultoras.js';
export * from './convites.js';
export * from './formatos.js';
export * from './potenciais.js';
export * from './vinculos.js';
export * from './reativacao.js';
export * from './tarefas.js';
export * from './compromissos.js';
export * from './cursos.js';
export * from './metas.js';
export * from './trilhas.js';
export * from './roteiros.js';
export * from './clientes.js';
export * from './vendas.js';
export * from './titulares.js';
export * from './eventos.js';
export {
  PAPEIS,
  PAPEL_CRIADOR,
  ROTULOS_DOS_PAPEIS,
  ehPapel,
  papelTemPermissao,
  type Papel,
  type Permissao,
} from './permissoes.js';
