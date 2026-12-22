import * as cheerio from "cheerio";
import type { Element } from "domhandler";
import type { MateriaIndice } from "./tipos";

function limpar(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

function inteiro(v: string | undefined): number | null {
  if (!v) return null;
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? n : null;
}

/**
 * Lê a árvore do índice de uma edição (`/html/{id}.html`) e devolve as matérias na ordem em que aparecem,
 * com o caminho de pastas (caderno › órgão › unidade › tipo de ato).
 */
export function parseIndice(html: string): MateriaIndice[] {
  const $ = cheerio.load(html);
  const materias: MateriaIndice[] = [];
  const vistos = new Set<number>();

  const percorrer = (ul: Element, caminho: string[]) => {
    $(ul)
      .children("li")
      .each((_, li) => {
        const $li = $(li);
        const pasta = $li.children("span.folder").first();
        if (pasta.length) {
          const nome = limpar(pasta.text());
          $li.children("ul").each((_, sub) => percorrer(sub, [...caminho, nome]));
          return;
        }
        const link = $li.find("a.linkMateria").first();
        if (!link.length) return;
        const id = inteiro(link.attr("identificador")) ?? inteiro(link.attr("data-materia-id"));
        if (id === null || vistos.has(id)) return;
        vistos.add(id);
        const protocolo = link.attr("data-protocolo")?.trim() || null;
        let titulo = limpar(link.text());
        // O texto do link vem como "#1267708 - DEC NUMERADO 25045".
        titulo = titulo.replace(/^#\s*\d+\s*-\s*/, "");
        materias.push({
          id,
          dataId: inteiro(link.attr("data-id")),
          protocolo,
          titulo,
          caminho,
          ordem: materias.length,
        });
      });
  };

  const raiz = $("ul#tree").first();
  if (raiz.length) percorrer(raiz.get(0) as Element, []);
  return materias;
}
