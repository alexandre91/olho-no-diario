import { describe, expect, it } from "vitest";
import { classificarPorRegras, resumoPorRegra } from "@/lib/ia/regras";
import { cortarEmFrase } from "@/lib/texto";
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

describe("resumo sem IA", () => {
  it("extrato de contrato: contratada, objeto e valor, sem as dotações", () => {
    const r = classificarPorRegras(pub(1377866)).resumo;
    expect(r.startsWith("Contratada: GARTNER DO BRASIL SERVIÇOS DE PESQUISA LTDA; Objeto: prestação de serviços")).toBe(true);
    expect(r.endsWith("Valor: R$ 4.243.300,00.")).toBe(true);
    expect(r).not.toContain("U.O.");
  });

  it("portaria: tira o preâmbulo e traz os nomes da tabela", () => {
    const r = classificarPorRegras(pub(1377672)).resumo;
    expect(r.startsWith("Convocar para Perícia presencial, no prazo de 15 (quinze) dias")).toBe(true);
    expect(r.endsWith("o(s) servidor(es): ROSAMARIA BARREIROS FERNANDEZ.")).toBe(true);
  });

  it("decreto: usa o art. 1º", () => {
    expect(classificarPorRegras(pub(1377910)).resumo.startsWith("Fica homologado o Decreto Municipal nº 182")).toBe(true);
  });

  it("pula cabeçalho em maiúsculas e linha igual ao título", () => {
    const texto =
      "PORTARIA N° 055 DE 18 DE DEZEMBRO DE 2026.\nDIRETORIA DE ADMINISTRAÇÃO TRIBUTÁRIA DA REGIÃO SUL\n" +
      "O SECRETÁRIO, no uso de suas atribuições legais, RESOLVE:\nArt. 1º - Designar os servidores abaixo para a comissão de revisão contratual.";
    expect(resumoPorRegra("PORTARIA N° 055 DE 18 DE DEZEMBRO DE 2026.", texto)).toBe(
      "Designar os servidores abaixo para a comissão de revisão contratual.",
    );
  });

  it("corta no fim da frase, nunca no meio da palavra", () => {
    const t = "Primeira frase curta. Segunda frase, nos termos do art. 5º da Lei nº 1.234, que passa bem do limite estabelecido.";
    expect(cortarEmFrase(t, 60)).toBe("Primeira frase curta.");
    expect(cortarEmFrase("Abc; def ghi jkl mno pqr stu vwx", 20)).toBe("Abc; def ghi jkl…");
    expect(cortarEmFrase(t, 500)).toBe(t);
  });
});
