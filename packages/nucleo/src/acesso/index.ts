export { AcessoPorContextoModule } from './acesso.module.js';
export { Contexto, type ContextoDaRequisicao } from './contexto.js';
export { CHAVE_PERMISSAO, CHAVE_PUBLICO, ExigePermissao, Publico } from './decoradores.js';
export { GuardaDeContexto, VERIFICADOR_DE_CONTEXTO } from './guarda-de-contexto.js';
export {
  chavePublicaDe,
  type ContextoAutenticado,
  EMISSOR_DO_CONTEXTO,
  emitirTokenDeContexto,
  PUBLICO_DO_CONTEXTO,
  TIPO_DO_TOKEN_DE_CONTEXTO,
  TokenDeContextoInvalido,
  VALIDADE_DO_CONTEXTO_EM_SEGUNDOS,
  type VerificadorDeContexto,
  verificadorPorJwksLocal,
  verificadorPorJwksRemoto,
} from './token-de-contexto.js';
export { gerarChavePrivadaDeContexto } from './chaves.js';
