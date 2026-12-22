import { ROTULOS_PESSOAL, tituloDeExibicao, unidadeDoEdital } from "../apresentacao";
import type { Pessoa } from "../consultas";
import type { Db } from "../db/conexao";
import { urlEdicao, urlMateria } from "../doe/cliente";
import { filtroParaSql } from "../filtro";
import type { ConteudoBoletim, Destaque, ItemBoletim, Secao, SecaoComposta } from "./tipos";

type Linha = {
  id: number;
  data: string;
  titulo: string;
  texto: string;
  caminho: string[];
  orgao: string | null;
  categoria: string | null;
  resumo: string | null;
  relevancia: number | null;
  pessoas: Pessoa[] | null;
  total_pessoas: number | null;
  valor_total: number | null;
  unidades: string[] | null;
};

export type ItemComTexto = ItemBoletim & { texto: string; secao: string };

/** Seleciona, para cada seção, as publicações das edições indicadas; cada publicação entra só na primeira seção. */
export async function selecionar(
  db: Db,
  secoes: Secao[],
  edicoes: number[],
): Promise<{ secao: Secao; linhas: Linha[] }[]> {
  const usados: number[] = [];
  const saida: { secao: Secao; linhas: Linha[] }[] = [];
  for (const secao of secoes) {
    const params: unknown[] = [edicoes, usados.slice()];
    const condicao = filtroParaSql(secao.filtro, params);
    const linhas = await db.query<Linha>(
      `select p.id, p.data::text as data, p.titulo, left(p.texto, 6000) as texto, p.caminho, p.orgao,
         e.categoria, e.resumo, e.relevancia, e.pessoas, e.total_pessoas, e.valor_total::float8 as valor_total, e.unidades
       from publicacoes p left join enriquecimentos e on e.publicacao_id = p.id
       where p.edicao_id = any($1::int[]) and not (p.id = any($2::int[])) and (${condicao})
       order by coalesce(e.relevancia, 1) desc, p.edicao_id, p.ordem`,
      params,
    );
    usados.push(...linhas.map((l) => l.id));
    saida.push({ secao, linhas });
  }
  return saida;
}

function paraItem(l: Linha): ItemBoletim {
  const titulo = tituloDeExibicao(l.titulo, l.texto);
  const pessoas = (l.pessoas ?? []).map((p) => p.nome).filter(Boolean);
  return {
    id: l.id,
    data: l.data,
    titulo,
    orgao: l.orgao,
    caminho: l.caminho,
    categoria: l.categoria,
    resumo: l.resumo ?? titulo,
    url: urlMateria(l.id),
    relevancia: l.relevancia ?? 1,
    ...(pessoas.length ? { pessoas, total_pessoas: Math.max(l.total_pessoas ?? 0, pessoas.length) } : {}),
    ...(l.valor_total ? { valor: l.valor_total } : {}),
  };
}

function comporSecao(secao: Secao, linhas: Linha[]): SecaoComposta {
  const itens = linhas.map(paraItem);
  const base = {
    id: secao.id,
    titulo: secao.titulo,
    descricao: secao.descricao,
    modo: secao.modo,
    total: itens.length,
    itens: itens.slice(0, secao.limite),
  };
  if (secao.modo === "contagem") {
    const contagem = new Map<string, number>();
    for (const l of linhas) {
      const u = unidadeDoEdital(l.titulo, l.texto, l.unidades ?? []);
      contagem.set(u, (contagem.get(u) ?? 0) + 1);
    }
    return {
      ...base,
      contagem: [...contagem].map(([rotulo, n]) => ({ rotulo, n })).sort((a, b) => b.n - a.n || a.rotulo.localeCompare(b.rotulo)),
    };
  }
  if (secao.modo === "pessoal") {
    const ordem = Object.keys(ROTULOS_PESSOAL);
    const grupos = new Map<string, ItemBoletim[]>();
    for (const item of base.itens) {
      const chave = item.categoria && ROTULOS_PESSOAL[item.categoria] ? item.categoria : "pessoal.outros";
      grupos.set(chave, [...(grupos.get(chave) ?? []), item]);
    }
    return {
      ...base,
      grupos: [...grupos]
        .sort(([a], [b]) => ordem.indexOf(a) - ordem.indexOf(b))
        .map(([c, xs]) => ({ rotulo: ROTULOS_PESSOAL[c], itens: xs })),
    };
  }
  return base;
}

/** Destaques sem IA: os itens mais relevantes das seções de lista e pessoal. */
export function destaquesPorRegra(secoes: SecaoComposta[], max = 3): Destaque[] {
  return secoes
    .filter((s) => s.modo !== "contagem")
    .flatMap((s) => s.itens)
    .filter((i) => i.relevancia >= 2)
    .sort((a, b) => b.relevancia - a.relevancia)
    .slice(0, max)
    .map((i) => ({ id: i.id, manchete: i.titulo, texto: i.resumo, url: i.url }));
}

export type Redator = (
  boletim: { titulo: string },
  secoes: SecaoComposta[],
  textos: Map<number, string>,
) => Promise<{ destaques: { id: number; manchete: string; texto: string }[]; resumos: Map<number, string> }>;

/** Monta o conteúdo de um boletim para as edições indicadas. Com `redator`, a IA escreve destaques e resumos. */
export async function comporBoletim(
  db: Db,
  boletim: { slug: string; titulo: string; secoes: Secao[] },
  data: string,
  edicoes: number[],
  opcoes: { redator?: Redator; log?: (m: string) => void } = {},
): Promise<ConteudoBoletim> {
  const eds = await db.query<{ id: number; numero: number; data: string; suplemento: boolean }>(
    "select id, numero, data::text as data, suplemento from edicoes where id = any($1::int[]) order by data, id",
    [edicoes],
  );
  const selecionadas = await selecionar(db, boletim.secoes, edicoes);
  const secoes = selecionadas.map(({ secao, linhas }) => comporSecao(secao, linhas));
  const textos = new Map(selecionadas.flatMap(({ linhas }) => linhas.map((l) => [l.id, l.texto] as const)));
  const total = secoes.reduce((n, s) => n + s.total, 0);

  let destaques = destaquesPorRegra(secoes);
  let redacao: ConteudoBoletim["redacao"] = "regras";
  if (opcoes.redator && total > 0) {
    try {
      const r = await opcoes.redator(boletim, secoes, textos);
      const porId = new Map(secoes.flatMap((s) => s.itens).map((i) => [i.id, i]));
      for (const s of secoes) {
        for (const i of s.itens) i.resumo = r.resumos.get(i.id) ?? i.resumo;
      }
      const validos = r.destaques.filter((d) => porId.has(d.id));
      if (validos.length) destaques = validos.map((d) => ({ ...d, url: porId.get(d.id)!.url }));
      redacao = "ia";
    } catch (e) {
      opcoes.log?.(`Redação por IA falhou, ficam os resumos da triagem: ${e instanceof Error ? e.message : e}`);
    }
  }

  return {
    versao: 1,
    boletim: { slug: boletim.slug, titulo: boletim.titulo },
    data,
    edicoes: eds.map((e) => ({ ...e, url: urlEdicao(e.id) })),
    destaques,
    secoes,
    total_itens: total,
    redacao,
  };
}
