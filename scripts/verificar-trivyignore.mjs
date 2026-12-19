// Confere o .trivyignore: toda exceção tem a data de revisão (exp:) e o motivo, e a data fica no máximo 6 meses à
// frente.
//
// Por que existe: o Trivy aceita uma exceção sem data e sem motivo, e uma exceção assim vale para sempre. Com a data,
// o Trivy volta a contar a vulnerabilidade quando ela passa, e a CI barra até alguém revisar (ADR 0034). O Trivy lê
// só o ID e o exp: de cada linha e ignora o resto, então o motivo pode ficar na mesma linha, depois de "#".
//
// Uso: node scripts/verificar-trivyignore.mjs [arquivo]   (padrão: .trivyignore na raiz)
// O teste (verificar-trivyignore.spec.mjs) também confere o arquivo do repositório, então a CI roda esta regra.
// Sem dependências (só o Node).
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MESES_NO_MAXIMO = 6;

const LINHA = /^(\S+) exp:(\d{4}-\d{2}-\d{2}) # motivo: (\S.*)$/;

function dataValida(texto) {
  const data = new Date(`${texto}T00:00:00Z`);
  return !Number.isNaN(data.getTime()) && data.toISOString().startsWith(texto) ? data : undefined;
}

/** Problemas do texto do .trivyignore; lista vazia quando está tudo certo. `hoje` é injetável para os testes. */
export function problemasDoTrivyignore(texto, hoje = new Date()) {
  const limite = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() + MESES_NO_MAXIMO, hoje.getUTCDate()));
  const problemas = [];
  texto.split(/\r?\n/).forEach((linhaBruta, indice) => {
    const linha = linhaBruta.trim();
    if (linha === '' || linha.startsWith('#')) return;
    const numero = indice + 1;
    const partes = LINHA.exec(linha);
    if (partes === null) {
      problemas.push(`linha ${numero}: use "ID exp:AAAA-MM-DD # motivo: ..."`);
      return;
    }
    const data = dataValida(partes[2]);
    if (data === undefined) problemas.push(`linha ${numero}: data de revisão inválida (${partes[2]})`);
    else if (data > limite)
      problemas.push(`linha ${numero}: revisão a mais de ${MESES_NO_MAXIMO} meses (${partes[2]})`);
  });
  return problemas;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arquivo = process.argv[2] ?? join(import.meta.dirname, '..', '.trivyignore');
  const problemas = problemasDoTrivyignore(readFileSync(arquivo, 'utf8'));
  if (problemas.length > 0) {
    console.error(`.trivyignore com problemas:\n${problemas.map((p) => `- ${p}`).join('\n')}`);
    process.exit(1);
  }
  console.log('.trivyignore ok');
}
