'use client';

/**
 * Ações de uma chamada só na Universidade MK: incluir os cursos oficiais que faltam, arquivar e desarquivar.
 */
import type { Curso, InclusaoDosCursosOficiais } from '@central/contratos';
import { BotaoDeAcao } from '../../../componentes/BotaoDeAcao';
import { enviarParaApi } from '../../../lib/api-cliente';

/** Inclui os cursos oficiais do PDF que faltam no catálogo. Pedir de novo não duplica nada. */
export function IncluirCursosOficiais({ quantidade }: { quantidade: number }) {
  return (
    <BotaoDeAcao
      rotulo={quantidade === 1 ? 'Incluir o curso oficial que falta' : `Incluir os ${quantidade} cursos oficiais`}
      rotuloEnviando="Incluindo…"
      executar={() => enviarParaApi<InclusaoDosCursosOficiais>('POST', '/api/cursos/oficiais')}
    />
  );
}

/** Arquivar tira o curso do catálogo e preserva os registros; dá para desarquivar depois. */
export function ArquivarCurso({ cursoId }: { cursoId: string }) {
  return (
    <BotaoDeAcao
      perigo
      rotulo="Arquivar curso"
      rotuloEnviando="Arquivando…"
      confirmacao="Arquivar este curso? Ele sai do catálogo, os registros das consultoras ficam, e dá para desarquivar depois."
      executar={() => enviarParaApi<Curso>('POST', `/api/cursos/${cursoId}/arquivar`)}
    />
  );
}

export function DesarquivarCurso({ cursoId }: { cursoId: string }) {
  return (
    <BotaoDeAcao
      rotulo="Desarquivar curso"
      rotuloEnviando="Desarquivando…"
      executar={() => enviarParaApi<Curso>('POST', `/api/cursos/${cursoId}/desarquivar`)}
    />
  );
}
