import { type Categoria, orgaoDoCaminho } from "../categorias";
import { cortarEmFrase } from "../texto";
import type { ItemTriagem, PublicacaoParaTriagem } from "./triagem";

/**
 * Classificação de reserva, sem IA, pela pasta do índice e por palavras do início do texto.
 * Usada quando a API da Anthropic não está configurada ou falha; a triagem por IA refaz depois (versão 0).
 */
const TESTES: [RegExp, Categoria][] = [
  [/edital de (intima[çc][ãa]o|notifica[çc][ãa]o|cientifica[çc][ãa]o)/i, "fiscal.intimacao"],
  [/per[íi]cia|junta m[ée]dica/i, "pessoal.pericia"],
  [/\b(exonerar|exonera|dispensar|dispensa) .{0,80}(cargo|fun[çc][ãa]o)/i, "pessoal.exoneracao"],
  [/\b(nomear|nomeia|designar|designa) .{0,120}(cargo|fun[çc][ãa]o|exercer)/i, "pessoal.nomeacao"],
  [/\bsubstitu(ir|i[çc][ãa]o)\b/i, "pessoal.substituicao"],
  [/aposentadoria|aposentar|pens[ãa]o por morte|abono de perman[êe]ncia/i, "pessoal.aposentadoria"],
  [/licen[çc]a|afastamento|f[ée]rias|viagem|di[áa]rias/i, "pessoal.licenca"],
  // REDA só em maiúsculas e como palavra inteira: "com a redação da Lei" não é seleção.
  [/(?<!\p{L})REDA(?!\p{L})/u, "pessoal.selecao"],
  [/processo seletivo|concurso p[úu]blico|convoca[çc][ãa]o de (candidatos|aprovados)/i, "pessoal.selecao"],
  [/cess[ãa]o|remo[çc][ãa]o|lota[çc][ãa]o|[àa] disposi[çc][ãa]o|redistribui/i, "pessoal.movimentacao"],
  [/progress[ãa]o|promo[çc][ãa]o|gratifica[çc][ãa]o|adicional|enquadramento/i, "pessoal.remuneracao"],
  [/sindic[âa]ncia|processo administrativo disciplinar|\bPAD\b|penalidade de/i, "pessoal.disciplinar"],
  [/CONSEF|julgamento|ac[óo]rd[ãa]o/i, "fiscal.julgamento"],
  [/conv[êe]nio|termo de (coopera[çc][ãa]o|fomento|colabora[çc][ãa]o)/i, "contratacao.convenio"],
  [/^\s*LEI\b|\bLEI N[ºo°]/i, "normativo.lei"],
  [/INSTRU[ÇC][ÃA]O NORMATIVA|PORTARIA NORMATIVA/i, "normativo.portaria"],
];

const PASTAS_LICITACAO: [RegExp, Categoria][] = [
  [/AVISOS DE LICITA/i, "contratacao.licitacao"],
  [/RESULTADOS|HOMOLOGA|RECURSOS/i, "contratacao.resultado"],
  [/DISPENSA|INEXIGIBILIDADE/i, "contratacao.dispensa"],
  [/CONTRATOS/i, "contratacao.contrato"],
];

function valorPrincipal(texto: string): number | null {
  const numero = (s: string) => Number(s.replace(/\./g, "").replace(",", "."));
  // Com várias notas ou parcelas, vale o total ("perfazendo o valor total de R$ ..."), não o primeiro valor.
  const totais = [...texto.matchAll(/(?:total|global|perfaz\w*)\D{0,30}R\$\s*([\d.]+,\d{2})/gi)]
    .map((m) => numero(m[1]))
    .filter(Number.isFinite);
  if (totais.length) return Math.max(...totais);
  const m = texto.match(/R\$\s*([\d.]+,\d{2})/);
  if (!m) return null;
  const v = numero(m[1]);
  return Number.isFinite(v) ? v : null;
}

/** Tamanho máximo do resumo sem IA: o bastante para o essencial do ato, cortado sempre no fim de uma frase. */
export const LIMITE_RESUMO_REGRA = 500;

const ACAO =
  /\b(resolve|nomear|exonerar|designar|dispensar|convoca|contrat|objeto|homolog|torna p[úu]blico|intima|notifica|cientifica|altera|disp[õo]e|fica[mr]?|autoriza|aprova|institui)/i;
const CAMPO_DE_EXTRATO =
  /^\s*(\d+\s*[.)-]\s*)?(contratad[ao]|empresa|credor|favorecid[ao]|objeto|valor|prazo|vig[êe]ncia|finalidade)\b/i;

function semAcento(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim().toLowerCase();
}

/** Extratos de contrato ("Contratante: ...; Contratada: ...; Objeto: ...; Valor: ..."): só os campos que importam. */
function resumoDeExtrato(linha: string): string | null {
  const partes = linha.split(";").map((p) => p.trim());
  const campos = partes
    .filter((p) => CAMPO_DE_EXTRATO.test(p))
    .map((p) => p.replace(/^\s*\d+\s*[.)-]\s*/, ""))
    .map((p) => (/^valor/i.test(p) ? (p.match(/^.*?R\$\s*[\d.]+,\d{2}/)?.[0] ?? p) : p));
  return campos.length >= 2 ? `${campos.join("; ")}.` : null;
}

/** Nomes em tabela logo após um "o(s) servidor(es):" (coluna em maiúsculas, sem números). */
function nomesEmTabela(linhas: string[]): string[] {
  const nomes: string[] = [];
  for (const l of linhas) {
    if (!l.includes("|")) break;
    for (const c of l.split("|").map((x) => x.trim())) {
      if (/^[A-ZÀ-Ý][A-ZÀ-Ý'´`. -]+$/.test(c) && c.split(/\s+/).length >= 2) nomes.push(c);
    }
  }
  return nomes;
}

/** Resumo sem IA: o dispositivo principal do ato (art. 1º, "resolve ...", campos do extrato), sem preâmbulo. */
export function resumoPorRegra(titulo: string, texto: string): string {
  const linhas = texto.split("\n").map((l) => l.replace(/\s+/g, " ").trim());
  const tituloNorm = semAcento(titulo);
  const uteis = linhas
    .map((l, i) => ({ l, i }))
    .filter(
      ({ l }) =>
        l.length >= 30 && /\p{Ll}/u.test(l) && !l.includes("|") && !/^considerando/i.test(l) && semAcento(l) !== tituloNorm,
    );
  const escolhida = uteis.find(({ l }) => /^art\.?\s*1/i.test(l)) ?? uteis.find(({ l }) => ACAO.test(l)) ?? uteis[0];
  if (!escolhida) return cortarEmFrase(titulo, LIMITE_RESUMO_REGRA);

  let base = escolhida.l;
  const extrato = resumoDeExtrato(base);
  if (extrato) return cortarEmFrase(extrato, LIMITE_RESUMO_REGRA);

  base = base.replace(/^art\.?\s*1\s*[º°o]?\s*[-–.]?\s*/i, "");
  const dispositivo = base.match(/\bno uso d.{0,300}?\b(resolve[mr]?|decreta)\b\s*:?\s*(.*)$/i);
  if (dispositivo && dispositivo[2].length >= 20) base = dispositivo[2];
  if (base.endsWith(":")) {
    const nomes = nomesEmTabela(linhas.slice(escolhida.i + 1).filter(Boolean));
    base = nomes.length
      ? `${base} ${nomes.slice(0, 10).join("; ")}${nomes.length > 10 ? ` e mais ${nomes.length - 10}` : ""}.`
      : `${base.slice(0, -1)}.`;
  }
  return cortarEmFrase(base.charAt(0).toUpperCase() + base.slice(1), LIMITE_RESUMO_REGRA);
}

export function classificarPorRegras(p: PublicacaoParaTriagem): ItemTriagem {
  const inicio = p.texto.slice(0, 1500);
  const caminho = p.caminho.join(" › ");
  // O Governador não aparece no caminho: os atos dele vêm em EXECUTIVO › DECRETOS..., DESPACHOS ou LEIS.
  const doGovernador = orgaoDoCaminho(p.caminho) === "GOVERNADOR";
  let categoria: Categoria = "administrativo.outros";

  if (p.caminho[0] === "MUNICÍPIOS") categoria = "municipal";
  else if (p.caminho[0] === "DIVERSOS") categoria = "particular";
  else if (p.caminho[0] === "LICITAÇÕES") {
    categoria = PASTAS_LICITACAO.find(([re]) => re.test(p.caminho[1] ?? ""))?.[1] ?? "contratacao.contrato";
    if (/aditivo|apostil|prorroga|rescis/i.test(`${p.titulo} ${inicio}`)) categoria = "contratacao.aditivo";
    if (/reconhecimento de d[ée]bito|indeniza[çc][ãa]o/i.test(`${caminho} ${p.titulo}`)) categoria = "contratacao.pagamento";
    if (/conv[êe]nio|termo de (coopera|fomento|colabora)/i.test(inicio)) categoria = "contratacao.convenio";
  } else {
    const achado = TESTES.find(([re]) => re.test(`${p.titulo}\n${inicio}`));
    if (achado) categoria = achado[1];
    else if (/DECRETOS NUMERADOS/i.test(caminho)) categoria = "normativo.decreto";
    // Norma fiscal e orçamento só quando o ato é do Governador ou da SEFAZ e o tema aparece logo no início.
    // Nos despachos do Governador, a decisão vem depois da lista de órgãos, na linha "Despacho: ...".
    const decisao = p.texto.match(/^\s*despacho:.*$/im)?.[0] ?? "";
    const abertura = `${p.titulo}\n${p.texto.slice(0, 400)}\n${decisao}`;
    const autoridade = doGovernador || p.caminho.includes("SECRETARIA DA FAZENDA");
    if (autoridade && /\b(ICMS|IPVA|ITCMD|RICMS)\b|benef[íi]cio fiscal|legisla[çc][ãa]o tribut[áa]ria/i.test(abertura)) {
      categoria = "fiscal.legislacao";
    } else if (autoridade && /cr[ée]dito (suplementar|especial)|suplementa[çc][ãa]o|programa[çc][ãa]o financeira/i.test(abertura)) {
      categoria = "financas.orcamento";
    }
  }

  const sefaz =
    p.caminho.includes("SECRETARIA DA FAZENDA") || /secretaria da fazenda|\bSEFAZ\b/i.test(p.texto.slice(0, 3000));
  // 1º e 2º escalão só por decreto do Governador; substituição eventual (férias) nunca conta.
  let escalao: ItemTriagem["escalao"] = "nenhum";
  if (doGovernador && (categoria === "pessoal.nomeacao" || categoria === "pessoal.exoneracao")) {
    // "Secretário", "Secretario" ou "Secretária" é a pessoa; "Secretaria", sem acento, é o órgão
    // ("cargo de Diretor da Secretaria da Administração" não é 1º escalão).
    if (/cargo .{0,40}Secret(?:[áa]rio|ária) (de Estado|d[aoe] [A-ZÀ-Ú])/.test(inicio) && !/Secret[áa]ri[oa] Executiv/i.test(inicio)) {
      escalao = "primeiro";
    } else if (/cargo .{0,40}(Subsecret[áa]ri|Chefe de Gabinete|Superintendente|Diretor[a]?[ -]Geral|Presidente)/i.test(inicio)) {
      escalao = "segundo";
    }
  }
  const valor = categoria.startsWith("contratacao") ? valorPrincipal(p.texto) : null;
  return {
    id: p.id,
    categoria,
    resumo: resumoPorRegra(p.titulo, p.texto),
    envolve_sefaz: sefaz,
    escalao,
    relevancia: valor && valor >= 1e6 ? "relevante" : escalao !== "nenhum" ? "relevante" : "normal",
    unidades_sefaz: [],
    pessoas: [],
    total_pessoas: 0,
    empresas: [],
    valor_total: valor,
  };
}

const SUBSTITUICAO_EVENTUAL = /f[ée]rias|aus[êe]ncias?|impedimentos?|afastamentos?|licen[çc]a|viagem|eventua/i;
const TRIBUTO =
  /\b(ICMS|IPVA|ITCMD|ITD|RICMS|PMPF|CONSEF|tribut[áa]ri[oa]s?|tributos?|impostos?|taxas?|al[íi]quotas?|fisca(l|is)|arrecada[çc][ãa]o|d[íi]vida ativa|receitas? p[úu]blicas?|base de c[áa]lculo|antecipa[çc][ãa]o)/i;
const TRIBUTO_ESTADUAL = /\b(ICMS|IPVA|ITCMD|ITD|RICMS|PMPF|CONSEF|contribuintes?)\b/i;
const ATO_DE_SERVIDOR = /imposto de renda|doen[çc]a grave|mol[ée]stia grave|\bmatr[íi]cula\b/i;
const INSTRUMENTO_DE_CONTRATO = /apostil|termo aditivo|aditivo|prorroga[çc][ãa]o|termo de (fomento|colabora[çc][ãa]o|coopera[çc][ãa]o)|conv[êe]nio/i;

/**
 * Travas por regra sobre a classificação da IA, para erros que ela repete:
 * substituição em férias ou "ausências e impedimentos" não é mudança de escalão;
 * norma tributária precisa citar tributo; apostilamento, aditivo e convênio são contratação, não orçamento.
 */
export function corrigirTriagem(item: ItemTriagem, p: PublicacaoParaTriagem): ItemTriagem {
  const r = { ...item };
  // Só o título e a primeira linha: decreto orçamentário pode citar "convênios" como fonte de recursos.
  const abertura = `${p.titulo}\n${p.texto.trimStart().split("\n")[0].slice(0, 300)}`;
  const ehDecretoOuLei = /^\s*(dec(reto)?|lei)\b/i.test(p.titulo) || /^\s*(decreto|lei)\b/i.test(abertura.split("\n")[1] ?? "");
  if (r.categoria === "pessoal.substituicao" && r.escalao !== "nenhum" && SUBSTITUICAO_EVENTUAL.test(p.texto)) {
    r.escalao = "nenhum";
  }
  // Isenção de imposto de renda por doença grave é ato individual de pessoal, não norma tributária.
  if (r.categoria === "fiscal.legislacao" && ATO_DE_SERVIDOR.test(p.texto) && !TRIBUTO_ESTADUAL.test(p.texto)) {
    r.categoria = "pessoal.remuneracao";
    return r;
  }
  const fiscalOuOrcamento = r.categoria === "fiscal.legislacao" || r.categoria.startsWith("financas");
  if (fiscalOuOrcamento && !ehDecretoOuLei && INSTRUMENTO_DE_CONTRATO.test(abertura)) {
    r.categoria = /apostil|aditivo|prorroga/i.test(abertura) ? "contratacao.aditivo" : "contratacao.convenio";
  } else if (r.categoria === "fiscal.legislacao" && !TRIBUTO.test(`${p.titulo}\n${p.texto}`)) {
    r.categoria = "administrativo.outros";
  }
  return r;
}

