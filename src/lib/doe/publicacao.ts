import * as cheerio from "cheerio";
import { createHash } from "node:crypto";

const QUEBRA = " ";
const CELULA = "␟";

/**
 * Converte o HTML de uma matéria (gerado pelo Word) em texto limpo: um parágrafo por linha
 * e as tabelas como "célula | célula".
 */
export function htmlParaTexto(html: string): string {
  const $ = cheerio.load(html);
  $("head, style, script, title, meta").remove();

  // As quebras de linha do código-fonte do Word são só formatação: viram espaço.
  $("body *")
    .add("body")
    .contents()
    .each((_, no) => {
      if (no.type === "text") no.data = no.data.replace(/\s+/g, " ");
    });

  $("br").replaceWith(QUEBRA);
  $("td, th").each((_, el) => {
    $(el).append(CELULA);
  });
  $("p, div, h1, h2, h3, h4, h5, h6, li, tr, table, blockquote").each((_, el) => {
    const $el = $(el);
    // Parágrafos dentro de uma célula ficam na mesma linha da tabela.
    const dentroDeCelula = el.tagName !== "tr" && el.tagName !== "table" && $el.parents("td, th").length > 0;
    $el.append(dentroDeCelula ? " " : QUEBRA);
  });

  const bruto = $("body").length ? $("body").text() : $.root().text();
  const linhas: string[] = [];
  for (const parte of bruto.split(QUEBRA)) {
    let linha = parte
      .replace(/ /g, " ")
      .replace(new RegExp(`\\s*${CELULA}\\s*$`), "")
      .replace(new RegExp(`\\s*${CELULA}\\s*`, "g"), " | ")
      .replace(/[ \t]+/g, " ")
      .trim();
    linha = linha.replace(/^(\|\s*)+|(\s*\|)+$/g, "").trim();
    if (linha) linhas.push(linha);
  }
  return linhas.join("\n");
}

export function hashTexto(texto: string): string {
  return createHash("sha256").update(texto).digest("hex");
}
