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

/** Vírgula antes de uma referência acessória ("…, conforme notas fiscais"): o que vem antes já se sustenta. */
const ANTES_DE_ACESSORIO =
  /,\s+(?=(conforme|nos termos|de acordo com|com base|com fundamento|mediante|em conformidade|observad[oa]s?|para fins|cuj[oa]s?)\b)/gi;

/** Posições de fim de frase (ou de oração terminada em ";") até `ate`, ignorando abreviações. */
function finsDeFrase(t: string, ate: number): number[] {
  const fins: number[] = [];
  for (const m of t.slice(0, ate + 1).matchAll(/[.;!?](?=\s|$)/g)) {
    const antes = t.slice(Math.max(0, m.index - 8), m.index + 1);
    if (m[0] === "." && ABREVIACAO.test(antes)) continue;
    fins.push(m.index);
  }
  return fins;
}

/**
 * Encurta um texto no fim da última frase (ou oração terminada em ";") que cabe no limite.
 * Sem frase que caiba: mantém a primeira frase inteira se ela passar pouco do limite, ou para antes
 * de uma referência acessória. Só corta no meio, com reticências, quando nada disso serve.
 */
export function cortarEmFrase(texto: string, limite: number): string {
  const t = texto.replace(/\s+/g, " ").trim();
  if (t.length <= limite) return t;
  const fechar = (fim: number) => `${t.slice(0, fim)}${t[fim] === "." || t[fim] === "!" || t[fim] === "?" ? t[fim] : "."}`;
  const fins = finsDeFrase(t, limite);
  const fim = fins.at(-1) ?? -1;
  if (fim >= limite * 0.25) return fechar(fim);
  const folga = finsDeFrase(t, Math.floor(limite * 1.2)).find((i) => i > limite);
  if (folga !== undefined) return fechar(folga);
  const acessorio = [...t.slice(0, limite).matchAll(ANTES_DE_ACESSORIO)].find((m) => m.index >= limite * 0.4);
  if (acessorio) return fechar(acessorio.index);
  const corte = t.slice(0, limite);
  const espaco = corte.lastIndexOf(" ");
  return `${corte.slice(0, espaco > limite * 0.7 ? espaco : limite).replace(/[,;:\s]+$/, "")}…`;
}

export function escaparHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
