import { z } from "zod";
import { nomeCategoria } from "./categorias";
import { normalizar } from "./texto";

const lista = z.array(z.string().trim().min(1).max(200)).max(30).default([]);

/**
 * Filtro de publicações. Cada grupo preenchido restringe o resultado (E entre grupos);
 * dentro de uma lista basta um item casar (OU), exceto em termos_todos e termos_nenhum.
 */
export const FiltroSchema = z.object({
  cadernos: lista, // EXECUTIVO, LICITAÇÕES, MUNICÍPIOS, DIVERSOS
  orgaos: lista, // nome do órgão como no índice, ex.: SECRETARIA DA FAZENDA
  caminho_contem: lista, // trecho de qualquer pasta do índice: unidade, tipo de ato
  categorias: lista, // "pessoal" (grupo inteiro) ou "pessoal.nomeacao"
  escalao_max: z.number().int().min(1).max(2).nullable().default(null),
  envolve_sefaz: z.boolean().nullable().default(null),
  termos_todos: lista,
  termos_algum: lista,
  termos_nenhum: lista,
});
export type Filtro = z.infer<typeof FiltroSchema>;

export function filtroVazio(f: Filtro): boolean {
  return (
    !f.cadernos.length &&
    !f.orgaos.length &&
    !f.caminho_contem.length &&
    !f.categorias.length &&
    f.escalao_max === null &&
    f.envolve_sefaz === null &&
    !f.termos_todos.length &&
    !f.termos_algum.length
  );
}

/** Normalização equivalente a `normalizar` feita dentro do SQL, para comparar pastas do caminho. */
const SQL_NORMALIZAR = (expr: string) =>
  `translate(lower(${expr}), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn')`;

/** Indício no texto de que o ato toca a SEFAZ: órgão, nome, sigla ou unidade fazendária. */
const SEFAZ_DETERMINISTICO = `(p.orgao = 'SECRETARIA DA FAZENDA'
  or p.busca @@ to_tsquery('portuguese', 'fazenda | sefaz | infaz | ifmt | consef | fazendaria | fazendario')
  or p.busca @@ phraseto_tsquery('portuguese', 'administracao tributaria'))`;

/**
 * Converte o filtro numa condição SQL sobre `publicacoes p left join enriquecimentos e`.
 * `params` recebe os valores; os marcadores continuam a numeração existente.
 */
export function filtroParaSql(f: Filtro, params: unknown[]): string {
  const p = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  const partes: string[] = [];
  const frase = (t: string) => `p.busca @@ phraseto_tsquery('portuguese', ${p(normalizar(t))})`;

  if (f.cadernos.length) partes.push(`p.caderno = any(${p(f.cadernos)}::text[])`);
  if (f.orgaos.length) {
    partes.push(`${SQL_NORMALIZAR("coalesce(p.orgao, '')")} = any(${p(f.orgaos.map(normalizar))}::text[])`);
  }
  if (f.caminho_contem.length) {
    const padroes = f.caminho_contem.map((t) => `%${normalizar(t).replace(/[%_\\]/g, "\\$&")}%`);
    partes.push(`exists (select 1 from unnest(p.caminho) c where ${SQL_NORMALIZAR("c")} like any(${p(padroes)}::text[]))`);
  }
  if (f.categorias.length) {
    const padroes = f.categorias.map((c) => (c.includes(".") ? c : `${c}%`));
    partes.push(`e.categoria like any(${p(padroes)}::text[])`);
  }
  if (f.escalao_max !== null) partes.push(`(e.escalao is not null and e.escalao <= ${p(f.escalao_max)}::int)`);
  if (f.envolve_sefaz !== null) {
    // A IA às vezes marca atos de outros órgãos sem relação com a SEFAZ: vale só com indício no texto.
    const cond = `(coalesce(e.envolve_sefaz, true) and ${SEFAZ_DETERMINISTICO})`;
    partes.push(f.envolve_sefaz ? cond : `not ${cond}`);
  }
  for (const t of f.termos_todos) partes.push(frase(t));
  if (f.termos_algum.length) partes.push(`(${f.termos_algum.map(frase).join(" or ")})`);
  for (const t of f.termos_nenhum) partes.push(`not ${frase(t)}`);

  return partes.length ? partes.join("\n  and ") : "true";
}

/** Descrição do filtro em português, para formulários e e-mails. */
export function descreverFiltro(f: Filtro): string {
  const ou = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} ou ${xs.at(-1)}` : (xs[0] ?? ""));
  const aspas = (xs: string[]) => xs.map((x) => `“${x}”`);
  const partes: string[] = [];
  if (f.categorias.length) partes.push(ou(f.categorias.map((c) => nomeCategoria(c).toLowerCase())));
  if (f.escalao_max) partes.push(f.escalao_max === 1 ? "do 1º escalão" : "do 1º ou 2º escalão");
  if (f.orgaos.length) partes.push(`do órgão ${ou(f.orgaos)}`);
  if (f.cadernos.length) partes.push(`no caderno ${ou(f.cadernos)}`);
  if (f.caminho_contem.length) partes.push(`em pasta com ${ou(aspas(f.caminho_contem))}`);
  if (f.envolve_sefaz === true) partes.push("que envolvam a SEFAZ");
  if (f.envolve_sefaz === false) partes.push("que não envolvam a SEFAZ");
  if (f.termos_todos.length) partes.push(`com ${aspas(f.termos_todos).join(" e ")}`);
  if (f.termos_algum.length) partes.push(`citando ${ou(aspas(f.termos_algum))}`);
  if (f.termos_nenhum.length) partes.push(`sem ${ou(aspas(f.termos_nenhum))}`);
  return partes.length ? `Publicações ${partes.join(", ")}` : "Todas as publicações";
}
