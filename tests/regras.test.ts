import { describe, expect, it } from "vitest";
import { classificarPorRegras } from "@/lib/ia/regras";
import { edicaoDeTeste } from "./apoio";

const pubs = new Map(edicaoDeTeste().publicacoes.map((p) => [p.id, p]));
const pub = (id: number) => pubs.get(id)!;

describe("classificação de reserva (sem IA)", () => {
  it("reconhece contratação da SEFAZ com valor", () => {
    const r = classificarPorRegras(pub(1377866));
    expect(r.categoria).toBe("contratacao.dispensa");
    expect(r.envolve_sefaz).toBe(true);
    expect(r.valor_total).toBe(4243300);
    expect(r.relevancia).toBe("relevante");
  });

  it("reconhece perícia médica", () => {
    const r = classificarPorRegras(pub(1377672));
    expect(r.categoria).toBe("pessoal.pericia");
    expect(r.escalao).toBe("nenhum");
  });

  it("não marca escalão fora de decreto do Governador", () => {
    const p = { id: 1, caminho: ["EXECUTIVO", "SECRETARIA DA EDUCAÇÃO", "UNEB", "Portarias"], titulo: "Portaria",
      texto: "resolve designar FULANA, para, em razão de férias, substituir o cargo em comissão de Diretor Geral" };
    expect(classificarPorRegras(p).escalao).toBe("nenhum");
    const d = { id: 2, caminho: ["EXECUTIVO", "GOVERNADOR", "DECRETOS SIMPLES"], titulo: "Decreto",
      texto: "O GOVERNADOR resolve nomear FULANO para exercer o cargo em comissão de Superintendente de Administração Tributária" };
    expect(classificarPorRegras(d)).toMatchObject({ categoria: "pessoal.nomeacao", escalao: "segundo" });
  });

  it("municípios e particulares", () => {
    expect(classificarPorRegras({ id: 3, caminho: ["MUNICÍPIOS", "Avisos", "X"], titulo: "t", texto: "x" }).categoria).toBe("municipal");
    expect(classificarPorRegras({ id: 4, caminho: ["DIVERSOS", "PARTICULAR"], titulo: "t", texto: "x" }).categoria).toBe("particular");
  });
});
