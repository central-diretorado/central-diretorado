/**
 * Formatos compartilhados por web e app, ligados aos formatos do contrato: datas sem hora como
 * "AAAA-MM-DD" e telefone só com os dígitos (DDD + número, 10 ou 11), como guarda o `telefoneSchema`.
 * Funções puras e testadas (formatos.spec.ts): a mesma regra nas duas telas.
 */

/**
 * "2026-12-02" -> "02/12/2026". Pelo texto, sem passar por `Date`: converter interpretaria a data como
 * meia-noite UTC, e no Brasil ela apareceria como o dia anterior.
 */
export function formatarDia(dia: string | null | undefined): string {
  if (!dia) return '—';
  const [ano, mes, diaDoMes] = dia.split('-');
  return ano && mes && diaDoMes ? `${diaDoMes}/${mes}/${ano}` : dia;
}

/** "02/12/2026" -> "2026-12-02". Devolve `null` se o texto não for uma data que existe (ex.: 31/02/2026). */
export function lerDiaDigitado(texto: string): string | null {
  const partes = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto.trim());
  if (!partes) return null;
  const [, dia, mes, ano] = partes;
  const iso = `${ano}-${mes}-${dia}`;
  const data = new Date(`${iso}T12:00:00Z`);
  return !Number.isNaN(data.getTime()) && data.toISOString().slice(0, 10) === iso ? iso : null;
}

/** Soma (ou subtrai) dias a uma data "AAAA-MM-DD". Conta em UTC ao meio-dia: o fuso não muda o dia. */
export function somarDias(dia: string, dias: number): string {
  const data = new Date(`${dia}T12:00:00Z`);
  data.setUTCDate(data.getUTCDate() + dias);
  return data.toISOString().slice(0, 10);
}

/**
 * Link do WhatsApp (wa.me) para um telefone guardado no formato do contrato. Sem código do país
 * (10 ou 11 dígitos: DDD + número), assume o Brasil (55). Telefone fora do formato não gera link.
 */
export function linkDoWhatsApp(telefone: string): string | null {
  const digitos = telefone.replace(/\D/g, '');
  if (digitos.length < 10 || digitos.length > 15) return null;
  const comPais = telefone.trim().startsWith('+') || digitos.length > 11 ? digitos : `55${digitos}`;
  return `https://wa.me/${comPais}`;
}

/** Link de ligação ("tel:") para um telefone no formato do contrato; `null` fora do formato. */
export function linkDeLigacao(telefone: string): string | null {
  const limpo = telefone.trim().replace(/[\s().-]/g, '');
  return /^\+?\d{10,15}$/.test(limpo) ? `tel:${limpo}` : null;
}

/**
 * Máscara do campo de telefone: "11912345678" vira "(11) 91234-5678" enquanto a pessoa digita; com 10 dígitos,
 * "(11) 1234-5678". Fica só com os dígitos e só põe um separador quando já há dígito depois dele: assim o backspace
 * apaga o dígito, sem travar num ")" ou num "-". O que se grava são só os dígitos (`telefoneSchema`).
 * O código do país no começo (colado de um contato) sai, com ou sem "+": 12 ou 13 dígitos começando por 55 são
 * 55 + DDD + número. Fora disso, com mais de 11 dígitos, mostra só os dígitos, sem máscara e sem cortar: o schema
 * recusa, e a pessoa corrige. Cortar o fim transformaria "5511912345678" num número válido e errado.
 * Com DDD 55 (RS), um dígito digitado a mais também cai na regra do código do país e muda o número; a máscara mostra
 * o resultado, e a pessoa confere antes de salvar.
 */
export function mascararTelefone(texto: string): string {
  const semMais = texto.trim().startsWith('+55') ? texto.trim().slice(3) : texto;
  const todos = semMais.replace(/\D/g, '').slice(0, 15);
  const comPais = (todos.length === 12 || todos.length === 13) && todos.startsWith('55');
  const digitos = comPais ? todos.slice(2) : todos;
  if (digitos.length === 0) return '';
  if (digitos.length > 11) return digitos;
  if (digitos.length <= 2) return `(${digitos}`;
  const ddd = digitos.slice(0, 2);
  const numero = digitos.slice(2);
  if (numero.length <= 4) return `(${ddd}) ${numero}`;
  const antesDoHifen = digitos.length === 11 ? 5 : 4;
  return `(${ddd}) ${numero.slice(0, antesDoHifen)}-${numero.slice(antesDoHifen)}`;
}

/**
 * Telefone guardado (só dígitos) para mostrar: "11912345678" -> "(11) 91234-5678". Fora do formato de 10 ou 11
 * dígitos (um telefone antigo, com código do país), volta como está, para não esconder nem mudar o que foi gravado.
 */
export function formatarTelefone(telefone: string): string {
  return /^\d{10,11}$/.test(telefone) ? mascararTelefone(telefone) : telefone;
}

/** Máscara do campo de data digitado: "02122026" vira "02/12/2026" enquanto a pessoa digita. */
export function mascararData(texto: string): string {
  const digitos = texto.replace(/\D/g, '').slice(0, 8);
  if (digitos.length <= 2) return digitos;
  if (digitos.length <= 4) return `${digitos.slice(0, 2)}/${digitos.slice(2)}`;
  return `${digitos.slice(0, 2)}/${digitos.slice(2, 4)}/${digitos.slice(4)}`;
}

/**
 * Centavos (inteiro) -> "R$ 1.234,56". Feito à mão, sem `Intl`: o resultado é o mesmo no servidor, na web e no app,
 * e não depende dos dados de idioma do motor JavaScript. Negativo leva o sinal antes do "R$".
 */
export function formatarReais(centavos: number | null | undefined): string {
  if (centavos === null || centavos === undefined || !Number.isFinite(centavos)) return '—';
  const absoluto = Math.abs(Math.trunc(centavos));
  const reais = Math.floor(absoluto / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const resto = String(absoluto % 100).padStart(2, '0');
  return `${centavos < 0 ? '-' : ''}R$ ${reais},${resto}`;
}

/**
 * Valor digitado em reais -> centavos. Aceita "12", "12,5", "12,50", "1.234,56" e "R$ 12,50"; devolve `null` para
 * texto vazio ou que não seja um valor (ex.: "12,345", "1,2,3", "-5"). O ponto só vale como separador de milhar.
 */
export function lerReaisDigitados(texto: string): number | null {
  const limpo = texto.replace(/^\s*R\$\s*/i, '').trim();
  const partes = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(limpo);
  if (!partes) return null;
  const [, inteiro = '', fracao = ''] = partes;
  const reais = Number(inteiro.replace(/\./g, ''));
  const centavos = Number(fracao.padEnd(2, '0'));
  const total = reais * 100 + centavos;
  return Number.isSafeInteger(total) ? total : null;
}
