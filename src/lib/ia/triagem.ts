import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { CATEGORIAS, type Categoria, LISTA_CATEGORIAS } from "../categorias";
import type { Db } from "../db/conexao";
import { cortarEmFrase, resumirTexto } from "../texto";
import { clienteIa, MODELO_TRIAGEM, somarUso, type Uso } from "./modelos";
import { classificarPorRegras, corrigirTriagem } from "./regras";

/** Suba quando mudar o prompt ou o esquema: publicações com versão menor são triadas de novo. */
export const VERSAO_TRIAGEM = 4;

const LIMITE_TEXTO = 6000;
const LIMITE_LOTE_CARACTERES = 24000;
const MAX_ITENS_LOTE = 12;

const PessoaSchema = z.object({
  nome: z.string().describe("Nome completo como no texto"),
  cargo: z.string().nullable().describe("Cargo ou função envolvida, se houver"),
  orgao: z.string().nullable().describe("Órgão ou unidade do cargo, se houver"),
  movimento: z
    .string()
    .nullable()
    .describe("O que acontece com a pessoa: nomeação, exoneração, perícia, licença, aposentadoria, cessão etc."),
});

const ItemSchema = z.object({
  id: z.number().int().describe("O id da publicação, igual ao recebido"),
  categoria: z.enum(LISTA_CATEGORIAS as [Categoria, ...Categoria[]]),
  resumo: z.string().describe("Uma frase, até 200 caracteres, dizendo o que o ato faz e com quem"),
  envolve_sefaz: z.boolean(),
  escalao: z.enum(["primeiro", "segundo", "nenhum"]),
  relevancia: z.enum(["rotina", "normal", "relevante", "destaque"]),
  unidades_sefaz: z.array(z.string()).describe("Unidades da SEFAZ citadas, pela sigla do texto ou nome curto"),
  pessoas: z.array(PessoaSchema).describe("Até 30 pessoas físicas citadas nominalmente como objeto do ato"),
  total_pessoas: z.number().int().describe("Quantas pessoas o ato atinge (pode ser maior que a lista)"),
  empresas: z.array(z.object({ nome: z.string(), cnpj: z.string().nullable() })),
  valor_total: z.number().nullable().describe("Valor principal em reais, se houver"),
});
const RespostaSchema = z.object({ itens: z.array(ItemSchema) });
export type ItemTriagem = z.infer<typeof ItemSchema>;

export const PROMPT_TRIAGEM = `Você classifica publicações do Diário Oficial do Estado da Bahia (DOE-BA) para um boletim de acompanhamento.
Cada publicação vem com id, caminho no índice do DOE (caderno › órgão › unidade › tipo de ato), título interno e texto.
Para cada uma, devolva um item com o mesmo id, sem pular nenhuma.

Categorias (use a mais específica; o prefixo é o grupo):
${Object.entries(CATEGORIAS)
  .map(([k, v]) => `- ${k}: ${v}`)
  .join("\n")}

Regras:
- resumo: uma frase objetiva em português, até 200 caracteres, com o essencial: quem, o quê, valor ou prazo quando houver.
  Ex.: "Nomeia Fulano de Tal para Diretor de Tecnologia da Informação da SEFAZ." / "Contrata Gartner do Brasil por R$ 4,24 mi para consultoria em TI (seleção direta BID)."
- envolve_sefaz: true se o ato é da Secretaria da Fazenda (SEFAZ) ou a afeta diretamente: servidor, cargo, unidade,
  contrato, convênio ou norma da SEFAZ, inclusive quando publicado por outro órgão (decreto do Governador, SAEB, PGE).
  Citação de passagem (ex.: "ouvida a SEFAZ" numa portaria de outro tema) não conta, salvo se a SEFAZ tem papel no ato.
  Se o texto não cita a SEFAZ, a Secretaria da Fazenda nem uma unidade dela, é false: ato de pessoal de outra
  secretaria (SESAB, SAEB etc.) não envolve a SEFAZ.
- escalao (só para nomeação, exoneração e substituição; nos demais casos "nenhum"):
  "primeiro" = secretário de Estado, procurador-geral, controlador-geral, comandante-geral, delegado-geral,
  dirigente máximo de autarquia, fundação ou empresa estatal;
  "segundo" = subsecretário, chefe de gabinete, superintendente, diretor-geral, diretor ou presidente de autarquia,
  fundação ou estatal, coordenador-executivo e cargos equivalentes de direção superior;
  demais cargos (diretores de unidade, coordenadores, gerentes, assessores, funções) = "nenhum".
  Substituição eventual (férias, "ausências e impedimentos", licença, viagem) é sempre "nenhum".
- categoria: "fiscal.legislacao" só para normas sobre tributos (ICMS, IPVA, ITCMD, RICMS, benefícios fiscais);
  "financas.orcamento" só para créditos orçamentários e programação financeira. Apostilamento, aditivo, convênio
  e termo de fomento são "contratacao", mesmo quando citam dotação, lei ou plano de trabalho.
  Ato sobre um servidor (ex.: isenção de imposto de renda por doença grave) é "pessoal", nunca "fiscal".
- relevancia: "rotina" para atos repetitivos (perícia, licença, férias, diárias, intimação, convocação em lote);
  "normal" para atos comuns; "relevante" para contratos acima de R$ 1 milhão, normas novas, nomeações de direção;
  "destaque" para 1º escalão, leis e decretos com efeito amplo, mudanças tributárias e contratações acima de R$ 10 milhões.
- unidades_sefaz: siglas ou nomes de unidades da SEFAZ citadas (ex.: GEINI, DTI, SAT, INFAZ Centro Sul, IFMT Sul, CCRED Norte).
  Use só o que está no texto; não expanda nem invente siglas.
- pessoas: só pessoas que são objeto do ato (nomeado, exonerado, convocado, contratado como pessoa física), não quem assina.
  Copie o nome como está. Se houver mais de 30, liste as 30 primeiras e informe o total em total_pessoas.
- Textos cortados terminam em "[texto cortado]"; classifique pelo que há.
- Municípios (caderno MUNICÍPIOS) = "municipal"; particulares (caderno DIVERSOS) = "particular".`;

export type PublicacaoParaTriagem = { id: number; caminho: string[]; titulo: string; texto: string };

function formatar(p: PublicacaoParaTriagem): string {
  const texto = p.texto.length > LIMITE_TEXTO ? `${resumirTexto(p.texto, LIMITE_TEXTO)}\n[texto cortado]` : p.texto;
  return `<publicacao id="${p.id}">\ncaminho: ${p.caminho.join(" › ")}\ntitulo: ${p.titulo}\n\n${texto}\n</publicacao>`;
}

/** Agrupa publicações em lotes por tamanho. */
export function montarLotes<T extends PublicacaoParaTriagem>(pubs: T[]): T[][] {
  const lotes: T[][] = [];
  let atual: T[] = [];
  let tamanho = 0;
  for (const p of pubs) {
    const t = Math.min(p.texto.length, LIMITE_TEXTO) + 200;
    if (atual.length && (tamanho + t > LIMITE_LOTE_CARACTERES || atual.length >= MAX_ITENS_LOTE)) {
      lotes.push(atual);
      atual = [];
      tamanho = 0;
    }
    atual.push(p);
    tamanho += t;
  }
  if (atual.length) lotes.push(atual);
  return lotes;
}

/** Chamada ao modelo para um lote; injetável nos testes. */
export type ClassificadorLote = (pubs: PublicacaoParaTriagem[], uso: Uso) => Promise<ItemTriagem[]>;

export const classificarComClaude: ClassificadorLote = async (pubs, uso) => {
  const resposta = await clienteIa().beta.messages.parse({
    model: MODELO_TRIAGEM,
    max_tokens: 16000,
    output_config: { effort: "low", format: betaZodOutputFormat(RespostaSchema) },
    system: [{ type: "text", text: PROMPT_TRIAGEM, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: pubs.map(formatar).join("\n\n") }],
  });
  somarUso(uso, resposta.usage);
  if (resposta.stop_reason === "refusal") throw new Error("Triagem recusada pelo modelo");
  if (resposta.stop_reason === "max_tokens") throw new Error("Triagem cortada por max_tokens");
  return resposta.parsed_output?.itens ?? [];
};

/** Regras sem IA para cadernos que não interessam ao boletim. */
export function triagemPorRegra(p: PublicacaoParaTriagem): ItemTriagem | null {
  const caderno = p.caminho[0];
  if (caderno !== "MUNICÍPIOS" && caderno !== "DIVERSOS") return null;
  return {
    id: p.id,
    categoria: caderno === "MUNICÍPIOS" ? "municipal" : "particular",
    resumo: p.titulo,
    envolve_sefaz: false,
    escalao: "nenhum",
    relevancia: "rotina",
    unidades_sefaz: [],
    pessoas: [],
    total_pessoas: 0,
    empresas: [],
    valor_total: null,
  };
}

const ESCALAO = { primeiro: 1, segundo: 2, nenhum: null } as const;
const RELEVANCIA = { rotina: 0, normal: 1, relevante: 2, destaque: 3 } as const;

async function gravar(db: Db, todos: { item: ItemTriagem; hash: string; modelo: string; versao?: number }[]) {
  // Uma linha por publicação: o upsert do Postgres não aceita o mesmo id duas vezes no mesmo comando.
  const itens = [...new Map(todos.map((x) => [x.item.id, x])).values()];
  if (!itens.length) return;
  const linhas = itens.map(({ item, hash, modelo, versao }) => ({
    publicacao_id: item.id,
    hash_texto: hash,
    modelo,
    versao: versao ?? VERSAO_TRIAGEM,
    categoria: item.categoria,
    resumo: cortarEmFrase(item.resumo, 500),
    envolve_sefaz: item.envolve_sefaz,
    escalao: ESCALAO[item.escalao],
    relevancia: RELEVANCIA[item.relevancia],
    unidades: item.unidades_sefaz,
    pessoas: item.pessoas.map((x) => ({ ...x })),
    total_pessoas: item.total_pessoas,
    empresas: item.empresas,
    valor_total: item.valor_total,
  }));
  await db.query(
    `insert into enriquecimentos (publicacao_id, hash_texto, modelo, versao, categoria, resumo, envolve_sefaz, escalao,
       relevancia, unidades, pessoas, total_pessoas, empresas, valor_total)
     select r.publicacao_id, r.hash_texto, r.modelo, r.versao, r.categoria, r.resumo, r.envolve_sefaz, r.escalao,
       r.relevancia, array(select jsonb_array_elements_text(r.unidades)), r.pessoas, r.total_pessoas, r.empresas,
       r.valor_total
     from jsonb_to_recordset($1::text::jsonb) as r(publicacao_id int, hash_texto text, modelo text, versao int, categoria text,
       resumo text, envolve_sefaz boolean, escalao smallint, relevancia smallint, unidades jsonb, pessoas jsonb,
       total_pessoas int, empresas jsonb, valor_total numeric)
     where exists (select 1 from publicacoes p where p.id = r.publicacao_id)
     on conflict (publicacao_id) do update set
       hash_texto = excluded.hash_texto, modelo = excluded.modelo, versao = excluded.versao,
       categoria = excluded.categoria, resumo = excluded.resumo, envolve_sefaz = excluded.envolve_sefaz,
       escalao = excluded.escalao, relevancia = excluded.relevancia, unidades = excluded.unidades,
       pessoas = excluded.pessoas, total_pessoas = excluded.total_pessoas, empresas = excluded.empresas,
       valor_total = excluded.valor_total,
       criado_em = now()`,
    [JSON.stringify(linhas)],
  );
}

/** Classificação de reserva (sem IA) gravada com versão 0, para a IA refazer quando estiver disponível. */
const VERSAO_RESERVA = 0;

export type ResultadoTriagem = { triadas: number; porRegra: number; reserva: number; falhas: number[]; uso: Uso };

/**
 * Tria as publicações sem classificação (ou com classificação de versão antiga) das edições indicadas.
 */
export async function triarEdicoes(
  db: Db,
  edicoes: number[],
  opcoes: { classificar?: ClassificadorLote; concorrencia?: number; somenteRegras?: boolean; log?: (m: string) => void } = {},
): Promise<ResultadoTriagem> {
  const classificar = opcoes.classificar ?? classificarComClaude;
  const log = opcoes.log ?? (() => {});
  const uso: Uso = { entrada: 0, saida: 0, cache: 0 };
  const todas = await db.query<PublicacaoParaTriagem & { hash: string; sem_triagem: boolean }>(
    `select p.id, p.caminho, p.titulo, p.texto, p.hash, (e.publicacao_id is null or e.hash_texto <> p.hash) as sem_triagem
     from publicacoes p left join enriquecimentos e on e.publicacao_id = p.id
     where p.edicao_id = any($1::int[]) and (e.publicacao_id is null or e.versao < $2 or e.hash_texto <> p.hash)
     order by p.edicao_id, p.ordem`,
    [edicoes, VERSAO_TRIAGEM],
  );
  // Sem IA, não adianta refazer o que já tem classificação de reserva.
  const pendentes = opcoes.somenteRegras ? todas.filter((p) => p.sem_triagem) : todas;
  const hashes = new Map(pendentes.map((p) => [p.id, p.hash]));

  const porRegra = pendentes.map(triagemPorRegra).filter((x): x is ItemTriagem => x !== null);
  await gravar(
    db,
    porRegra.map((item) => ({ item, hash: hashes.get(item.id)!, modelo: "regra" })),
  );
  const restantes = pendentes.filter((p) => !triagemPorRegra(p));
  if (opcoes.somenteRegras) {
    await gravarReserva(db, restantes);
    log(`Triagem sem IA: ${restantes.length} por regras de reserva, ${porRegra.length} por regra fixa.`);
    return { triadas: 0, porRegra: porRegra.length, reserva: restantes.length, falhas: [], uso };
  }
  const paraIa = restantes;
  const lotes = montarLotes(paraIa);
  log(`Triagem: ${paraIa.length} publicações em ${lotes.length} lotes (${porRegra.length} por regra).`);

  const falhas: number[] = [];
  let triadas = 0;
  const processar = async (lote: PublicacaoParaTriagem[], tentativa: number): Promise<void> => {
    let itens: ItemTriagem[] = [];
    try {
      itens = await classificar(lote, uso);
    } catch (e) {
      log(`  lote de ${lote.length} falhou: ${e instanceof Error ? e.message : e}`);
    }
    const esperados = new Set(lote.map((p) => p.id));
    // O modelo às vezes repete um item no lote: vale a primeira ocorrência.
    const vistos = new Set<number>();
    const porId = new Map(lote.map((p) => [p.id, p]));
    const validos = itens
      .filter((i) => esperados.has(i.id) && !vistos.has(i.id) && Boolean(vistos.add(i.id)))
      .map((i) => corrigirTriagem(i, porId.get(i.id)!));
    await gravar(
      db,
      validos.map((item) => ({ item, hash: hashes.get(item.id)!, modelo: MODELO_TRIAGEM })),
    );
    triadas += validos.length;
    const faltando = lote.filter((p) => !validos.some((v) => v.id === p.id));
    if (!faltando.length) return;
    // Na primeira falha (lote inteiro ou itens pulados), refaz uma a uma; na segunda, desiste.
    if (tentativa === 0) {
      for (const p of faltando) await processar([p], 1);
    } else {
      falhas.push(...faltando.map((p) => p.id));
    }
  };

  let proximo = 0;
  const trabalhadores = Array.from({ length: Math.min(opcoes.concorrencia ?? 4, lotes.length) }, async () => {
    while (proximo < lotes.length) {
      const i = proximo++;
      await processar(lotes[i], 0);
      if ((i + 1) % 10 === 0) log(`  ${i + 1}/${lotes.length} lotes`);
    }
  });
  await Promise.all(trabalhadores);
  // O que a IA não conseguiu classificar entra no boletim pela regra de reserva; a próxima execução tenta de novo.
  const semIa = paraIa.filter((p) => falhas.includes(p.id));
  await gravarReserva(db, semIa);
  return { triadas, porRegra: porRegra.length, reserva: semIa.length, falhas, uso };
}

async function gravarReserva(db: Db, pubs: (PublicacaoParaTriagem & { hash: string })[]) {
  await gravar(
    db,
    pubs.map((p) => ({ item: classificarPorRegras(p), hash: p.hash, modelo: "regra-reserva", versao: VERSAO_RESERVA })),
  );
}
