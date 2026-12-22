import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { CATEGORIAS } from "../categorias";
import { type Filtro, FiltroSchema } from "../filtro";
import { BETA_FALLBACK, clienteIa, MODELO_EDITORIAL } from "./modelos";

/**
 * Siglas com nome por extenso conhecido. Só entra aqui o que foi confirmado; o modelo não deve inventar expansões.
 */
export const GLOSSARIO: Record<string, string> = {
  GEINI: "Gerência de Inteligência Analítica e Inovação",
  DTI: "Diretoria de Tecnologia da Informação",
  SAT: "Superintendência de Administração Tributária",
  SEFAZ: "Secretaria da Fazenda",
  SAEB: "Secretaria da Administração",
  PGE: "Procuradoria Geral do Estado",
  INFAZ: "Inspetoria Fazendária",
  IFMT: "Inspetoria de Fiscalização de Mercadorias em Trânsito",
  CONSEF: "Conselho de Fazenda Estadual",
};

const lista = z.array(z.string());
const SaidaSchema = z.object({
  titulo: z.string().describe("Nome curto para o alerta, até 60 caracteres"),
  explicacao: z.string().describe("Uma frase dizendo o que o filtro pega e eventuais limitações"),
  filtro: z.object({
    cadernos: lista,
    orgaos: lista,
    caminho_contem: lista,
    categorias: lista,
    escalao_max: z.number().int().nullable(),
    envolve_sefaz: z.boolean().nullable(),
    termos_todos: lista,
    termos_algum: lista,
    termos_nenhum: lista,
  }),
});

function prompt(orgaos: string[]): string {
  return `Você converte o pedido de uma pessoa num filtro de publicações do Diário Oficial do Estado da Bahia (DOE-BA).

Campos do filtro (listas vazias e null quando não usados; grupos preenchidos combinam com E):
- cadernos: entre EXECUTIVO, LICITAÇÕES, MUNICÍPIOS, DIVERSOS.
- orgaos: nomes EXATOS da lista de órgãos abaixo (casa qualquer um).
- caminho_contem: trecho de pasta do índice do DOE, como nome de unidade ("Diretoria Administrativa") ou tipo de ato ("Portarias").
- categorias: grupos (pessoal, contratacao, normativo, fiscal, financas, administrativo) ou categorias exatas da lista abaixo.
- escalao_max: 1 (só 1º escalão) ou 2 (1º e 2º escalão), para nomeações e exonerações de dirigentes.
- envolve_sefaz: true para atos da SEFAZ ou que a afetam, mesmo publicados por outro órgão.
- termos_todos: frases que precisam estar todas no texto.
- termos_algum: frases das quais basta uma (use para nome de pessoa, sigla e nome por extenso da mesma unidade).
- termos_nenhum: frases que excluem a publicação.

Regras:
- Nome de pessoa: termos_algum com o nome completo como a pessoa escreveu. Não abrevie.
- Sigla de unidade: ponha a sigla e, se estiver no glossário, o nome por extenso, ambos em termos_algum. Não invente expansões.
- "Nomeações e exonerações" = categorias pessoal.nomeacao, pessoal.exoneracao (e pessoal.substituicao se fizer sentido).
- Prefira o filtro mais simples que atende ao pedido. Não restrinja caderno ou órgão sem o pedido indicar.
- A busca de termos ignora acentos e maiúsculas e aceita plural simples.

Categorias:
${Object.entries(CATEGORIAS)
  .map(([k, v]) => `- ${k}: ${v}`)
  .join("\n")}

Glossário de siglas:
${Object.entries(GLOSSARIO)
  .map(([k, v]) => `- ${k}: ${v}`)
  .join("\n")}

Órgãos (nomes como aparecem no índice):
${orgaos.map((o) => `- ${o}`).join("\n")}`;
}

export type FiltroInterpretado = { titulo: string; explicacao: string; filtro: Filtro };

/** Converte um pedido em linguagem natural num filtro estruturado. */
export async function interpretarPedido(pedido: string, orgaos: string[]): Promise<FiltroInterpretado> {
  const resposta = await clienteIa().beta.messages.parse({
    model: MODELO_EDITORIAL,
    max_tokens: 4000,
    betas: [BETA_FALLBACK],
    fallbacks: "default",
    output_config: { effort: "low", format: betaZodOutputFormat(SaidaSchema) },
    system: prompt(orgaos),
    messages: [{ role: "user", content: pedido.slice(0, 1000) }],
  });
  if (resposta.stop_reason === "refusal") throw new Error("Não consegui interpretar esse pedido.");
  const r = resposta.parsed_output;
  if (!r) throw new Error("Resposta vazia do modelo.");
  const orgaosValidos = new Set(orgaos);
  const filtro = FiltroSchema.parse({
    ...r.filtro,
    orgaos: r.filtro.orgaos.filter((o) => orgaosValidos.has(o)),
    escalao_max: r.filtro.escalao_max === 1 || r.filtro.escalao_max === 2 ? r.filtro.escalao_max : null,
  });
  return { titulo: r.titulo.slice(0, 80), explicacao: r.explicacao.slice(0, 400), filtro };
}
