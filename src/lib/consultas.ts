import type { Db } from "./db/conexao";
import { urlEdicao, urlMateria } from "./doe/cliente";
import { type Filtro, filtroParaSql } from "./filtro";
import { normalizar } from "./texto";

export type Edicao = {
  id: number;
  data: string;
  numero: number;
  suplemento: boolean;
  tipo: string;
  paginas: number | null;
  total_publicacoes: number;
  url_doe: string;
};

export type PublicacaoResumo = {
  id: number;
  edicao_id: number;
  data: string;
  ordem: number;
  titulo: string;
  caminho: string[];
  caderno: string;
  orgao: string | null;
  categoria: string | null;
  resumo: string | null;
  escalao: number | null;
  envolve_sefaz: boolean | null;
  url_doe: string;
  trecho?: string;
};

export type Pessoa = { nome: string; cargo?: string | null; orgao?: string | null; movimento?: string | null };

export type PublicacaoCompleta = PublicacaoResumo & {
  protocolo: string | null;
  texto: string;
  hash: string;
  pessoas: Pessoa[];
  empresas: { nome: string; cnpj?: string | null }[];
  unidades: string[];
  valor_total: number | null;
  relevancia: number | null;
};

const COLUNAS_RESUMO = `p.id, p.edicao_id, p.data::text as data, p.ordem, p.titulo, p.caminho, p.caderno, p.orgao,
  e.categoria, e.resumo, e.escalao, e.envolve_sefaz`;

function comUrl<T extends { id: number }>(r: T): T & { url_doe: string } {
  return { ...r, url_doe: urlMateria(r.id) };
}

export async function listarEdicoes(
  db: Db,
  opcoes: { de?: string; ate?: string; limite?: number } = {},
): Promise<Edicao[]> {
  const linhas = await db.query<Omit<Edicao, "url_doe">>(
    `select id, data::text as data, numero, suplemento, tipo, paginas, total_publicacoes
     from edicoes
     where ($1::date is null or data >= $1::date) and ($2::date is null or data <= $2::date)
     order by data desc, id desc
     limit $3`,
    [opcoes.de ?? null, opcoes.ate ?? null, Math.min(opcoes.limite ?? 30, 366)],
  );
  return linhas.map((e) => ({ ...e, url_doe: urlEdicao(e.id) }));
}

export async function obterEdicao(
  db: Db,
  id: number,
): Promise<(Edicao & { publicacoes: PublicacaoResumo[] }) | null> {
  const [e] = await db.query<Omit<Edicao, "url_doe">>(
    `select id, data::text as data, numero, suplemento, tipo, paginas, total_publicacoes from edicoes where id = $1`,
    [id],
  );
  if (!e) return null;
  const publicacoes = await db.query<Omit<PublicacaoResumo, "url_doe">>(
    `select ${COLUNAS_RESUMO}
     from publicacoes p left join enriquecimentos e on e.publicacao_id = p.id
     where p.edicao_id = $1 order by p.ordem`,
    [id],
  );
  return { ...e, url_doe: urlEdicao(e.id), publicacoes: publicacoes.map(comUrl) };
}

export async function obterPublicacao(db: Db, id: number): Promise<PublicacaoCompleta | null> {
  const [p] = await db.query<Omit<PublicacaoCompleta, "url_doe">>(
    `select ${COLUNAS_RESUMO}, p.protocolo, p.texto, p.hash,
       coalesce(e.pessoas, '[]'::jsonb) as pessoas, coalesce(e.empresas, '[]'::jsonb) as empresas,
       coalesce(e.unidades, '{}') as unidades, e.valor_total::float8 as valor_total, e.relevancia
     from publicacoes p left join enriquecimentos e on e.publicacao_id = p.id
     where p.id = $1`,
    [id],
  );
  return p ? comUrl(p) : null;
}

export type ParametrosBusca = {
  q?: string;
  filtro?: Filtro;
  de?: string;
  ate?: string;
  edicoes?: number[];
  pagina?: number;
  porPagina?: number;
};

export async function buscarPublicacoes(
  db: Db,
  b: ParametrosBusca,
): Promise<{ total: number; pagina: number; por_pagina: number; itens: PublicacaoResumo[] }> {
  const params: unknown[] = [];
  const p = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  const condicoes: string[] = [];
  const q = b.q?.trim() ? normalizar(b.q) : "";
  if (q) condicoes.push(`p.busca @@ websearch_to_tsquery('portuguese', ${p(q)})`);
  if (b.de) condicoes.push(`p.data >= ${p(b.de)}::date`);
  if (b.ate) condicoes.push(`p.data <= ${p(b.ate)}::date`);
  if (b.edicoes?.length) condicoes.push(`p.edicao_id = any(${p(b.edicoes)}::int[])`);
  if (b.filtro) condicoes.push(`(${filtroParaSql(b.filtro, params)})`);

  const porPagina = Math.min(Math.max(b.porPagina ?? 20, 1), 100);
  const pagina = Math.max(b.pagina ?? 1, 1);
  const linhas = await db.query<Omit<PublicacaoResumo, "url_doe"> & { total: number; texto_inicio: string }>(
    `select ${COLUNAS_RESUMO}, left(p.texto, 30000) as texto_inicio, count(*) over ()::int as total
     from publicacoes p left join enriquecimentos e on e.publicacao_id = p.id
     where ${condicoes.length ? condicoes.join(" and ") : "true"}
     order by p.data desc, p.edicao_id desc, p.ordem
     limit ${p(porPagina)} offset ${p((pagina - 1) * porPagina)}`,
    params,
  );
  const termos = termosDaBusca([q, ...(b.filtro?.termos_todos ?? []), ...(b.filtro?.termos_algum ?? [])].join(" "));
  return {
    total: linhas[0]?.total ?? 0,
    pagina,
    por_pagina: porPagina,
    itens: linhas.map(({ total: _t, texto_inicio, ...r }) => ({
      ...comUrl(r),
      trecho: trecho(texto_inicio, termos),
    })),
  };
}

const PALAVRAS_VAZIAS = new Set(["de", "da", "do", "das", "dos", "e", "a", "o", "em", "para", "por", "com", "or", "no", "na"]);

export function termosDaBusca(q: string): string[] {
  return normalizar(q.replace(/["()-]/g, " "))
    .split(" ")
    .filter((t) => t.length > 1 && !PALAVRAS_VAZIAS.has(t));
}

/** Trecho do texto em torno da primeira ocorrência de um dos termos (comparação sem acento). */
export function trecho(texto: string, termos: string[], tamanho = 240): string {
  const plano = texto.replace(/\s+/g, " ");
  if (!termos.length) return cortar(plano, 0, tamanho);
  // Normaliza caractere a caractere para manter as posições.
  const norm = Array.from(plano, (c) => c.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().charAt(0) || " ").join("");
  // Ocorrências de cada termo (raiz tolera plural e flexões simples).
  const ocorrencias: { pos: number; termo: number }[] = [];
  termos.forEach((t, termo) => {
    const raiz = t.length > 5 ? t.slice(0, t.length - 2) : t;
    for (let i = norm.indexOf(raiz), n = 0; i >= 0 && n < 50; i = norm.indexOf(raiz, i + 1), n++) {
      ocorrencias.push({ pos: i, termo });
    }
  });
  if (!ocorrencias.length) return cortar(plano, 0, tamanho);
  // Janela que reúne mais termos diferentes; empate fica com a primeira.
  let melhor = ocorrencias[0].pos;
  let melhorQtd = 0;
  for (const o of ocorrencias) {
    const qtd = new Set(ocorrencias.filter((x) => x.pos >= o.pos && x.pos < o.pos + tamanho * 0.6).map((x) => x.termo))
      .size;
    if (qtd > melhorQtd || (qtd === melhorQtd && o.pos < melhor)) {
      melhor = o.pos;
      melhorQtd = qtd;
    }
  }
  return cortar(plano, Math.max(0, melhor - Math.floor(tamanho / 4)), tamanho);
}

function cortar(texto: string, inicio: number, tamanho: number): string {
  let ini = inicio;
  if (ini > 0) {
    const espaco = texto.indexOf(" ", ini);
    ini = espaco >= 0 && espaco - ini < 20 ? espaco + 1 : ini;
  }
  const fim = Math.min(texto.length, ini + tamanho);
  let corte = texto.slice(ini, fim);
  if (fim < texto.length) {
    const ultimo = corte.lastIndexOf(" ");
    if (ultimo > tamanho * 0.7) corte = corte.slice(0, ultimo);
  }
  return `${ini > 0 ? "… " : ""}${corte}${fim < texto.length ? " …" : ""}`;
}

export async function listarOrgaos(db: Db, dias = 90): Promise<{ orgao: string; publicacoes: number }[]> {
  return db.query(
    `select orgao, count(*)::int as publicacoes from publicacoes
     where orgao is not null and caderno in ('EXECUTIVO', 'LICITAÇÕES') and data >= current_date - $1::int
     group by orgao order by orgao`,
    [dias],
  );
}
