import type { Categoria } from "../categorias";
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
  [/\bREDA\b|processo seletivo|concurso p[úu]blico|convoca[çc][ãa]o de (candidatos|aprovados)/i, "pessoal.selecao"],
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
  const m = texto.match(/R\$\s*([\d.]+,\d{2})/);
  if (!m) return null;
  const v = Number(m[1].replace(/\./g, "").replace(",", "."));
  return Number.isFinite(v) ? v : null;
}

function primeiraFrase(titulo: string, texto: string): string {
  const linhas = texto.split("\n").map((l) => l.trim()).filter((l) => l.length > 20);
  const base = linhas.find((l) => /resolve|nomear|exonerar|contrat|objeto|homolog|convoca|torna p[úu]blico|altera|disp[õo]e/i.test(l)) ?? linhas[0] ?? titulo;
  return base.length > 200 ? `${base.slice(0, 197)}…` : base;
}

export function classificarPorRegras(p: PublicacaoParaTriagem): ItemTriagem {
  const inicio = p.texto.slice(0, 1500);
  const caminho = p.caminho.join(" › ");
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
    const abertura = `${p.titulo}\n${p.texto.slice(0, 400)}`;
    const autoridade = p.caminho[1] === "GOVERNADOR" || p.caminho.includes("SECRETARIA DA FAZENDA");
    if (autoridade && /\b(ICMS|IPVA|ITCMD|RICMS)\b|benef[íi]cio fiscal|legisla[çc][ãa]o tribut[áa]ria/i.test(abertura)) {
      categoria = "fiscal.legislacao";
    } else if (autoridade && /cr[ée]dito (suplementar|especial)|programa[çc][ãa]o financeira/i.test(abertura)) {
      categoria = "financas.orcamento";
    }
  }

  const sefaz =
    p.caminho.includes("SECRETARIA DA FAZENDA") || /secretaria da fazenda|\bSEFAZ\b/i.test(p.texto.slice(0, 3000));
  // 1º e 2º escalão só por decreto do Governador; substituição eventual (férias) nunca conta.
  let escalao: ItemTriagem["escalao"] = "nenhum";
  if (p.caminho[1] === "GOVERNADOR" && (categoria === "pessoal.nomeacao" || categoria === "pessoal.exoneracao")) {
    if (/cargo .{0,40}(Secret[áa]ri[oa] de Estado|Secret[áa]ri[oa] d[aoe] [A-Z])/.test(inicio) && !/Secret[áa]ri[oa] Executiv/i.test(inicio)) {
      escalao = "primeiro";
    } else if (/cargo .{0,40}(Subsecret[áa]ri|Chefe de Gabinete|Superintendente|Diretor[a]?[ -]Geral|Presidente)/i.test(inicio)) {
      escalao = "segundo";
    }
  }
  const valor = categoria.startsWith("contratacao") ? valorPrincipal(p.texto) : null;
  return {
    id: p.id,
    categoria,
    resumo: primeiraFrase(p.titulo, p.texto),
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
