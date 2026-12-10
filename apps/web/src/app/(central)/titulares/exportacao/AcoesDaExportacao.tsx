'use client';

import ui from '../../../../componentes/ui.module.css';
import estilos from './exportacao.module.css';

/**
 * Baixar o arquivo JSON e imprimir a declaração. O arquivo é montado no navegador, com os dados que a página já
 * recebeu: o servidor não guarda cópia (ADR 0032).
 */
export function AcoesDaExportacao({ conteudo, nomeDoArquivo }: { conteudo: string; nomeDoArquivo: string }) {
  function baixar() {
    const url = URL.createObjectURL(new Blob([conteudo], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = nomeDoArquivo;
    document.body.append(link);
    link.click();
    link.remove();
    // Libera o arquivo da memória depois que o download começou.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  return (
    <span className={`${ui.acoes} ${estilos.naoImprimir}`}>
      <button type="button" className={ui.botaoSecundario} onClick={baixar}>
        Baixar os dados (JSON)
      </button>
      <button type="button" className={ui.botao} onClick={() => window.print()}>
        Imprimir ou salvar em PDF
      </button>
    </span>
  );
}
