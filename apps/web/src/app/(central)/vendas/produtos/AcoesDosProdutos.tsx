'use client';

/** Ações de uma chamada só no catálogo: arquivar e desarquivar o produto. */
import { BotaoDeAcao } from '../../../../componentes/BotaoDeAcao';
import { enviarParaApi } from '../../../../lib/api-cliente';

export function ArquivarProduto({ produtoId }: { produtoId: string }) {
  return (
    <BotaoDeAcao
      perigo
      rotulo="Arquivar produto"
      rotuloEnviando="Arquivando…"
      confirmacao="Arquivar este produto? Ele sai das vendas novas; as vendas já registradas continuam iguais."
      executar={() => enviarParaApi('POST', `/api/produtos/${produtoId}/arquivar`)}
    />
  );
}

export function DesarquivarProduto({ produtoId }: { produtoId: string }) {
  return (
    <BotaoDeAcao
      rotulo="Desarquivar produto"
      rotuloEnviando="Desarquivando…"
      executar={() => enviarParaApi('POST', `/api/produtos/${produtoId}/desarquivar`)}
    />
  );
}
