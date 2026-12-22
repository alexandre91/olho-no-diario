/** Minúsculas, sem acentos e com espaços simples: base da busca e dos filtros. */
export function normalizar(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}$%§º°ª/.,;:()\-\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Texto a indexar para busca, com limite para não estourar o tsvector em publicações enormes. */
export function textoDeBusca(partes: string[], limite = 200_000): string {
  return normalizar(partes.join(" \n ")).slice(0, limite);
}

export function resumirTexto(texto: string, limite: number): string {
  if (texto.length <= limite) return texto;
  const corte = texto.slice(0, limite);
  const ultimoEspaco = corte.lastIndexOf(" ");
  return `${corte.slice(0, ultimoEspaco > limite * 0.8 ? ultimoEspaco : limite)}…`;
}

/** Abreviações que terminam em ponto sem encerrar a frase ("art.", "n.", "inc."). */
const ABREVIACAO = /\b(arts?|n|nº|n°|inc|al|sr|sra|dr|dra|prof|p|pág|fls|proc|ltda|s\.a|cia|exmo|exma)\.$/i;

/**
 * Encurta um texto no fim da última frase (ou oração terminada em ";") que cabe no limite.
 * Só corta no meio de uma frase, com reticências, se nenhuma frase completa couber.
 */
export function cortarEmFrase(texto: string, limite: number): string {
  const t = texto.replace(/\s+/g, " ").trim();
  if (t.length <= limite) return t;
  let fim = -1;
  for (const m of t.slice(0, limite + 1).matchAll(/[.;!?](?=\s|$)/g)) {
    const antes = t.slice(Math.max(0, m.index - 8), m.index + 1);
    if (m[0] === "." && ABREVIACAO.test(antes)) continue;
    fim = m.index;
  }
  if (fim >= limite * 0.25) return `${t.slice(0, fim)}${t[fim] === ";" ? "." : t[fim]}`;
  const corte = t.slice(0, limite);
  const espaco = corte.lastIndexOf(" ");
  return `${corte.slice(0, espaco > limite * 0.7 ? espaco : limite).replace(/[,;:\s]+$/, "")}…`;
}

export function escaparHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
