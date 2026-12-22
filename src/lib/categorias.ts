/** Taxonomia usada na triagem. O prefixo antes do ponto é o grupo. */
export const CATEGORIAS = {
  "pessoal.nomeacao": "Nomeação ou designação para cargo ou função",
  "pessoal.exoneracao": "Exoneração ou dispensa de cargo ou função",
  "pessoal.substituicao": "Substituição temporária em cargo ou função",
  "pessoal.movimentacao": "Cessão, remoção, lotação, disposição ou transferência",
  "pessoal.aposentadoria": "Aposentadoria, pensão ou abono de permanência",
  "pessoal.licenca": "Licença, afastamento, férias ou viagem",
  "pessoal.pericia": "Convocação para perícia ou junta médica",
  "pessoal.remuneracao": "Progressão, promoção, enquadramento, gratificação ou adicional",
  "pessoal.disciplinar": "Processo disciplinar, sindicância ou penalidade a servidor",
  "pessoal.selecao": "Concurso, seleção, REDA, convocação ou posse de aprovados",
  "pessoal.outros": "Outros atos de pessoal",
  "contratacao.licitacao": "Aviso de licitação, edital ou pregão",
  "contratacao.resultado": "Resultado, homologação, adjudicação ou recurso de licitação",
  "contratacao.dispensa": "Dispensa, inexigibilidade ou seleção direta",
  "contratacao.contrato": "Contrato, extrato ou ata de registro de preços",
  "contratacao.aditivo": "Aditivo, apostilamento, prorrogação ou rescisão de contrato",
  "contratacao.convenio": "Convênio, termo de cooperação, fomento ou parceria",
  "contratacao.pagamento": "Reconhecimento de dívida, indenização ou quitação",
  "contratacao.sancao": "Sanção ou penalidade a fornecedor",
  "normativo.lei": "Lei",
  "normativo.decreto": "Decreto regulamentar ou de organização",
  "normativo.portaria": "Portaria, instrução ou resolução normativa",
  "normativo.colegiado": "Ato de conselho, comissão ou grupo de trabalho",
  "fiscal.legislacao": "Norma tributária: ICMS, IPVA, ITCMD, benefícios, RICMS",
  "fiscal.intimacao": "Edital de intimação, notificação ou cientificação a contribuinte",
  "fiscal.julgamento": "Decisão do CONSEF ou parecer em processo fiscal",
  "fiscal.regime": "Regime especial, credenciamento, inscrição ou benefício a contribuinte",
  "financas.orcamento": "Crédito orçamentário, programação financeira, contas públicas",
  "administrativo.outros": "Outros atos administrativos",
  "municipal": "Publicação de município",
  "particular": "Publicação de particular (empresas, associações)",
} as const;

export type Categoria = keyof typeof CATEGORIAS;
export const LISTA_CATEGORIAS = Object.keys(CATEGORIAS) as Categoria[];

export const GRUPOS: Record<string, string> = {
  pessoal: "Pessoal",
  contratacao: "Contratações",
  normativo: "Normas",
  fiscal: "Fiscal e tributário",
  financas: "Finanças e orçamento",
  administrativo: "Administrativo",
  municipal: "Municípios",
  particular: "Particulares",
};

export function nomeCategoria(c: string): string {
  return (CATEGORIAS as Record<string, string>)[c] ?? GRUPOS[c] ?? c;
}

/** Órgão a partir do caminho no índice: EXECUTIVO › órgão; LICITAÇÕES › tipo › órgão; MUNICÍPIOS › tipo › ente. */
export function orgaoDoCaminho(caminho: string[]): string | null {
  const [caderno, a, b] = caminho;
  if (caderno === "EXECUTIVO") {
    if (!a) return null;
    return /^(DECRETOS|DESPACHOS|LEIS)/i.test(a) ? "GOVERNADOR" : a;
  }
  if (caderno === "LICITAÇÕES" || caderno === "MUNICÍPIOS") return b ?? null;
  return null;
}
