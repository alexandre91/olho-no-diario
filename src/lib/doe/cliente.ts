import { getJson, getTexto } from "./http";
import { parseIndice } from "./indice";
import { hashTexto, htmlParaTexto } from "./publicacao";
import type { EdicaoColetada, EdicaoDoe, FalhaColeta, MateriaIndice, Publicacao } from "./tipos";

type ItemEdicaoApi = {
  id: string;
  data: string; // dd/mm/aaaa
  suplemento: number | string;
  numero: string;
  tipo_edicao_nome?: string;
  paginas?: string;
};
type RespostaEdicoes = { erro: boolean; msg?: string; itens?: ItemEdicaoApi[] };

function dataIso(ddmmaaaa: string): string {
  const [d, m, a] = ddmmaaaa.split("/");
  return `${a}-${m}-${d}`;
}

function paraEdicao(i: ItemEdicaoApi): EdicaoDoe {
  return {
    id: Number(i.id),
    data: dataIso(i.data),
    numero: Number(i.numero),
    suplemento: Number(i.suplemento) === 1,
    tipo: i.tipo_edicao_nome ?? "Diário Oficial do Estado da Bahia",
    paginas: i.paginas ? Number(i.paginas) : null,
  };
}

/** Edições publicadas numa data (AAAA-MM-DD). Lista vazia se não houve edição. */
export async function edicoesDaData(data: string): Promise<EdicaoDoe[]> {
  const r = await getJson<RespostaEdicoes>(`/apifront/portal/edicoes/edicoes_from_data/${data}.json`);
  if (r.erro || !r.itens) return [];
  return r.itens.map(paraEdicao).sort((a, b) => a.id - b.id);
}

/** As edições mais recentes (inclui suplementos), da mais nova para a mais antiga. */
export async function ultimasEdicoes(): Promise<EdicaoDoe[]> {
  const r = await getJson<RespostaEdicoes>("/apifront/portal/edicoes/ultimas_edicoes.json");
  if (r.erro || !r.itens) return [];
  return r.itens.map(paraEdicao);
}

export async function indiceDaEdicao(idEdicao: number): Promise<MateriaIndice[]> {
  return parseIndice(await getTexto(`/html/${idEdicao}.html`));
}

export async function htmlDaMateria(idMateria: number): Promise<string> {
  return getTexto(`/apifront/portal/edicoes/publicacoes_ver_conteudo/${idMateria}`);
}

/** Endereço público do texto de uma matéria no site do DOE (abre sem cadastro). */
export function urlMateria(idMateria: number): string {
  return `https://dool.egba.ba.gov.br/apifront/portal/edicoes/publicacoes_ver_conteudo/${idMateria}`;
}

/** Endereço da edição na versão HTML do DOE. */
export function urlEdicao(idEdicao: number): string {
  return `https://dool.egba.ba.gov.br/ver-html/${idEdicao}/#e:${idEdicao}`;
}

async function emLotes<T, R>(itens: T[], concorrencia: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const resultados: R[] = new Array(itens.length);
  let proximo = 0;
  const trabalhadores = Array.from({ length: Math.min(concorrencia, itens.length) }, async () => {
    while (proximo < itens.length) {
      const i = proximo++;
      resultados[i] = await fn(itens[i]);
    }
  });
  await Promise.all(trabalhadores);
  return resultados;
}

/** Baixa o índice e o texto de todas as matérias de uma edição. */
export async function coletarEdicao(
  edicao: EdicaoDoe,
  opcoes: { concorrencia?: number; aoProgredir?: (feitas: number, total: number) => void } = {},
): Promise<EdicaoColetada> {
  const indice = await indiceDaEdicao(edicao.id);
  const falhas: FalhaColeta[] = [];
  let feitas = 0;
  const resultados = await emLotes(indice, opcoes.concorrencia ?? 2, async (m): Promise<Publicacao | null> => {
    try {
      const texto = htmlParaTexto(await htmlDaMateria(m.id));
      return { ...m, edicaoId: edicao.id, data: edicao.data, texto, hash: hashTexto(texto) };
    } catch (e) {
      falhas.push({ id: m.id, erro: e instanceof Error ? e.message : String(e) });
      return null;
    } finally {
      feitas++;
      opcoes.aoProgredir?.(feitas, indice.length);
    }
  });
  return {
    fonte: "doe-ba",
    versao: 1,
    edicao,
    coletadaEm: new Date().toISOString(),
    publicacoes: resultados.filter((p): p is Publicacao => p !== null),
    falhas,
  };
}
