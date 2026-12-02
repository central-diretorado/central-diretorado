/**
 * Formatos compartilhados por web e app, ligados aos formatos do contrato: datas sem hora como
 * "AAAA-MM-DD" e telefone só com dígitos ("+" opcional no início), como guarda o `telefoneSchema`.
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

/** Máscara do campo de data digitado: "02122026" vira "02/12/2026" enquanto a pessoa digita. */
export function mascararData(texto: string): string {
  const digitos = texto.replace(/\D/g, '').slice(0, 8);
  if (digitos.length <= 2) return digitos;
  if (digitos.length <= 4) return `${digitos.slice(0, 2)}/${digitos.slice(2)}`;
  return `${digitos.slice(0, 2)}/${digitos.slice(2, 4)}/${digitos.slice(4)}`;
}
