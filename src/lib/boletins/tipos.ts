import { z } from "zod";
import { FiltroSchema } from "../filtro";

export const SecaoSchema = z.object({
  id: z.string().min(1).max(40),
  titulo: z.string().min(1).max(120),
  descricao: z.string().max(300).default(""),
  filtro: FiltroSchema,
  /** lista = um item por publicação; pessoal = agrupado por tipo de ato, com nomes; contagem = só totais por unidade */
  modo: z.enum(["lista", "pessoal", "contagem"]).default("lista"),
  limite: z.number().int().min(1).max(200).default(60),
});
export type Secao = z.infer<typeof SecaoSchema>;
export const SecoesSchema = z.array(SecaoSchema).min(1).max(12);

export type ItemBoletim = {
  id: number;
  data: string;
  titulo: string;
  orgao: string | null;
  caminho: string[];
  categoria: string | null;
  resumo: string;
  url: string;
  relevancia: number;
  pessoas?: string[];
  total_pessoas?: number;
  valor?: number | null;
};

export type SecaoComposta = {
  id: string;
  titulo: string;
  descricao: string;
  modo: Secao["modo"];
  total: number;
  itens: ItemBoletim[];
  grupos?: { rotulo: string; itens: ItemBoletim[] }[];
  contagem?: { rotulo: string; n: number }[];
};

export type Destaque = { id: number; manchete: string; texto: string; url: string };

export type ConteudoBoletim = {
  versao: 1;
  boletim: { slug: string; titulo: string };
  data: string;
  edicoes: { id: number; numero: number; data: string; suplemento: boolean; url: string }[];
  destaques: Destaque[];
  secoes: SecaoComposta[];
  total_itens: number;
  redacao: "regras" | "ia";
};
