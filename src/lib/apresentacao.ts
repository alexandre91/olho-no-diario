const INICIO_DE_ATO =
  /^(PORTARIA|DECRETO|LEI|INSTRU[ÇC][ÃA]O|RESOLU[ÇC][ÃA]O|EDITAL|RESUMO|EXTRATO|AVISO|TERMO|ATO|DESPACHO|CONTRATO|ATA|AVISO|RETIFICA|ERRATA|COMUNICADO|DELIBERA|PARECER|ACÓRDÃO|ACORDAO|CONVOCA|HOMOLOGA|RESULTADO|NOTIFICA|AUTORIZA|ORDEM)/i;

/** O título interno do DOE costuma ser nome de arquivo; quando for, usa a primeira linha que identifica o ato. */
export function tituloDeExibicao(titulo: string, texto: string): string {
  const pareceArquivo = /_|^\w{2,6}$|^\d|\.docx?$/i.test(titulo.trim()) || titulo.length < 6;
  const linhas = texto.split("\n").slice(0, 8).map((l) => l.trim());
  const ato = linhas.find((l) => INICIO_DE_ATO.test(l) && l.length >= 8);
  if (ato && (pareceArquivo || ato.length < 140)) return limitar(ato.replace(/\s*[–-]\s*$/, ""), 140);
  if (!pareceArquivo) return limitar(titulo, 140);
  return limitar(linhas[0] || titulo, 140);
}

function limitar(s: string, n: number): string {
  if (s.length <= n) return s;
  const c = s.slice(0, n);
  return `${c.slice(0, Math.max(c.lastIndexOf(" "), n * 0.7))}…`;
}

/** Unidade de um edital de intimação: "M1 (INFAZ CENTRO SUL) Edital 06" → "INFAZ CENTRO SUL". */
export function unidadeDoEdital(titulo: string, texto: string, unidades: string[]): string {
  const m = titulo.match(/\(([^)]{3,60})\)/);
  if (m) return m[1].trim().toUpperCase();
  if (unidades[0]) return unidades[0].toUpperCase();
  const linha = texto.split("\n").find((l) => /INSPETORIA|INFAZ|IFMT|COORDENA/i.test(l));
  return linha ? limitar(linha.trim().toUpperCase(), 60) : "SEFAZ";
}

/** O resumo, ou vazio quando só repete o título (comum nos atos sem texto além do cabeçalho). */
export function resumoUtil(i: { titulo: string; resumo: string }): string {
  const limpo = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();
  return limpo(i.resumo) === limpo(i.titulo) ? "" : i.resumo;
}

/** Número de edição como o DOE mostra: 24.544. */
export function numeroEdicao(n: number): string {
  return n.toLocaleString("pt-BR");
}

export function formatarValor(v: number): string {
  if (v >= 1e9) return `R$ ${(v / 1e9).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} bi`;
  if (v >= 1e6) return `R$ ${(v / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} mi`;
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Rótulos curtos para agrupar atos de pessoal. */
export const ROTULOS_PESSOAL: Record<string, string> = {
  "pessoal.nomeacao": "Nomeações e designações",
  "pessoal.exoneracao": "Exonerações e dispensas",
  "pessoal.substituicao": "Substituições",
  "pessoal.movimentacao": "Cessões, remoções e lotações",
  "pessoal.aposentadoria": "Aposentadorias e pensões",
  "pessoal.licenca": "Licenças e afastamentos",
  "pessoal.pericia": "Perícias médicas",
  "pessoal.remuneracao": "Progressões, gratificações e adicionais",
  "pessoal.disciplinar": "Processos disciplinares",
  "pessoal.selecao": "Seleções, concursos e REDA",
  "pessoal.outros": "Outros atos de pessoal",
};
