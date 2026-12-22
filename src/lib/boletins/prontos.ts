import { FiltroSchema } from "../filtro";
import type { Secao } from "./tipos";

const SEFAZ = "SECRETARIA DA FAZENDA";
const f = FiltroSchema.parse;

const ESCALAO: Secao = {
  id: "escalao",
  titulo: "Governo: 1º e 2º escalão",
  descricao: "Nomeações, exonerações e substituições de dirigentes em todo o Executivo estadual.",
  filtro: f({ categorias: ["pessoal.nomeacao", "pessoal.exoneracao", "pessoal.substituicao"], escalao_max: 2 }),
  modo: "pessoal",
  limite: 80,
};

/** Seções do Boletim SEFAZ, na ordem do e-mail. Uma publicação aparece só na primeira seção em que casar. */
export const SECOES_SEFAZ: Secao[] = [
  {
    id: "contratacoes",
    titulo: "SEFAZ: contratações",
    descricao: "Contratos, aditivos, licitações, dispensas, atas e resultados.",
    filtro: f({ orgaos: [SEFAZ], categorias: ["contratacao"] }),
    modo: "lista",
    limite: 60,
  },
  {
    id: "pessoal",
    titulo: "SEFAZ: pessoal",
    descricao: "Todas as movimentações de servidores e cargos da SEFAZ, com os nomes.",
    filtro: f({ categorias: ["pessoal"], envolve_sefaz: true }),
    modo: "pessoal",
    limite: 200,
  },
  {
    id: "normas",
    titulo: "SEFAZ: normas e atos",
    descricao: "Portarias, instruções e atos administrativos da SEFAZ.",
    filtro: f({
      orgaos: [SEFAZ],
      categorias: ["normativo", "administrativo", "financas", "fiscal.legislacao", "fiscal.regime", "fiscal.julgamento"],
    }),
    modo: "lista",
    limite: 60,
  },
  {
    id: "intimacoes",
    titulo: "SEFAZ: editais de intimação",
    descricao: "Editais a contribuintes, contados por unidade.",
    filtro: f({ orgaos: [SEFAZ], categorias: ["fiscal.intimacao"] }),
    modo: "contagem",
    limite: 200,
  },
  {
    id: "legislacao",
    titulo: "Legislação fiscal",
    descricao: "Leis e decretos sobre tributos, finanças e orçamento, de qualquer órgão.",
    filtro: f({ categorias: ["fiscal.legislacao", "financas.orcamento"], cadernos: ["EXECUTIVO"] }),
    modo: "lista",
    limite: 40,
  },
  { ...ESCALAO },
  {
    id: "outros",
    titulo: "Outros órgãos citando a SEFAZ",
    descricao: "Atos de outros órgãos que envolvem a SEFAZ.",
    filtro: f({ envolve_sefaz: true, cadernos: ["EXECUTIVO", "LICITAÇÕES"] }),
    modo: "lista",
    limite: 40,
  },
];

export type BoletimPronto = {
  slug: string;
  titulo: string;
  descricao: string;
  tipo: "editorial" | "filtro";
  secoes: Secao[];
};

export const BOLETINS_PRONTOS: BoletimPronto[] = [
  {
    slug: "sefaz",
    titulo: "Boletim SEFAZ",
    descricao:
      "Tudo o que saiu sobre a Secretaria da Fazenda da Bahia: contratações, pessoal (nominal), normas, editais, " +
      "legislação fiscal, outros órgãos citando a SEFAZ e as mudanças de 1º e 2º escalão do governo.",
    tipo: "editorial",
    secoes: SECOES_SEFAZ,
  },
  {
    slug: "escalao",
    titulo: "Nomeações 1º e 2º escalão",
    descricao: "Quem entrou e quem saiu da direção do Executivo estadual: secretários, superintendentes, diretores-gerais e presidentes de autarquias, fundações e estatais.",
    tipo: "filtro",
    secoes: [{ ...ESCALAO, titulo: "Nomeações e exonerações" }],
  },
];
