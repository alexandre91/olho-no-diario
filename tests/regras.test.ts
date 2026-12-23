import { describe, expect, it } from "vitest";
import { classificarPorRegras, corrigirTriagem, resumoPorRegra } from "@/lib/ia/regras";
import type { ItemTriagem } from "@/lib/ia/triagem";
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
    const d = { id: 2, caminho: ["EXECUTIVO", "DECRETOS SIMPLES"], titulo: "Decreto",
      texto: "O GOVERNADOR resolve nomear FULANO para exercer o cargo em comissão de Superintendente de Administração Tributária" };
    expect(classificarPorRegras(d)).toMatchObject({ categoria: "pessoal.nomeacao", escalao: "segundo" });
  });

  it("1º escalão é o Secretário, não um cargo dentro da Secretaria", () => {
    const decreto = (texto: string) => ({ id: 3, caminho: ["EXECUTIVO", "DECRETOS SIMPLES"], titulo: "Decreto", texto });
    expect(classificarPorRegras(decreto("O GOVERNADOR resolve nomear FULANO para exercer o cargo de Secretário de Cultura")).escalao).toBe("primeiro");
    expect(classificarPorRegras(decreto("O GOVERNADOR resolve nomear FULANA para exercer o cargo de Secretária da Saúde")).escalao).toBe("primeiro");
    expect(classificarPorRegras(decreto("O GOVERNADOR resolve nomear FULANO para exercer o cargo de Secretario de Estado")).escalao).toBe("primeiro");
    expect(classificarPorRegras(decreto("O GOVERNADOR resolve nomear FULANO para o cargo de Diretor da Secretaria da Administração")).escalao).toBe("nenhum");
  });

  it("atos do Governador, que vêm sem o Governador no caminho", () => {
    const financeiro = { id: 5, caminho: ["EXECUTIVO", "DECRETOS FINANCEIROS"], titulo: "DEC FINANCEIRO 145",
      texto: "DECRETO FINANCEIRO Nº 145 DE 22 DE DEZEMBRO DE 2026\nAbre aos Orçamentos Fiscal e da Seguridade Social crédito suplementar, na forma que indica.\nO GOVERNADOR DO ESTADO DA BAHIA, no uso de suas atribuições, DECRETA:\nArt. 1º - Fica aberto o crédito suplementar no valor de R$ 555.996.454,00." };
    expect(classificarPorRegras(financeiro).categoria).toBe("financas.orcamento");
    const orgaos = Array.from({ length: 12 }, (_, i) => `Secretaria de Teste Número ${i + 1}`).join(", ");
    const despacho = { id: 6, caminho: ["EXECUTIVO", "DESPACHOS"], titulo: "2212DESPACHOS_Edição extra",
      texto: `DESPACHOS\nDESPACHO DO SENHOR GOVERNADOR DO ESTADO\nEm 22/12/2026\nProcesso SEI nº 017.10719.2026.0004175-01\nÓrgãos: ${orgaos}.\n` +
        "Despacho: Autorizo. Para efeito do que dispõe o art. 62, inciso III, da Lei nº 2.322/66, com a redação da Lei nº 2.588/68, considero de interesse público a despesa decorrente da suplementação solicitada neste processo." };
    expect(classificarPorRegras(despacho).categoria).toBe("financas.orcamento");
    const icms = { id: 7, caminho: ["EXECUTIVO", "DECRETOS NUMERADOS"], titulo: "DEC NUMERADO 25050",
      texto: "DECRETO Nº 25.050 DE 22 DE DEZEMBRO DE 2026\nAltera o Regulamento do ICMS, aprovado pelo Decreto nº 13.780, de 16 de março de 2012." };
    expect(classificarPorRegras(icms).categoria).toBe("fiscal.legislacao");
    const secretaria = { ...icms, caminho: ["EXECUTIVO", "SECRETARIA DA EDUCAÇÃO", "Portarias"] };
    expect(classificarPorRegras(secretaria).categoria).not.toBe("fiscal.legislacao");
  });

  it("REDA só como sigla: \"com a redação da Lei\" não é seleção", () => {
    const t = (texto: string) => ({ id: 8, caminho: ["EXECUTIVO", "SECRETARIA DA SAÚDE", "Portarias"], titulo: "Portaria", texto });
    expect(classificarPorRegras(t("Altera o art. 2º, com a redação da Lei nº 2.588/68.")).categoria).not.toBe("pessoal.selecao");
    expect(classificarPorRegras(t("Convoca candidatos aprovados no REDA nº 01/2026.")).categoria).toBe("pessoal.selecao");
  });

  it("valor: com várias notas, vale o total", () => {
    const p = { id: 9, caminho: ["LICITAÇÕES", "RECONHECIMENTO DE DÉBITO", "SECRETARIA DA FAZENDA"], titulo: "Termo de Reconhecimento de Débito",
      texto: "Objeto: Reconhecimento de débito, conforme Notas Fiscais de nºs 1, no valor de R$ 14.057,86 - 2, no valor de R$ 14.184,83 e 3, no valor total de R$ 14.011,49 - perfazendo o valor total de R$ 42.254,18; Forma de pagamento: 8 dias." };
    expect(classificarPorRegras(p).valor_total).toBe(42254.18);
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

  it("frase única: inteira se passa pouco do limite; senão, para antes da referência acessória", () => {
    const curta = "Objeto: reconhecimento de débito pelos serviços de telefonia fixa do lote II, referente ao contrato extinto.";
    expect(cortarEmFrase(curta, 100)).toBe(curta);
    const longa =
      "Objeto: reconhecimento de débito pelos serviços de telefonia fixa do lote II, referente ao Contrato SF/PS/DA/15/20, " +
      "conforme Notas Fiscais de nºs.1600211539766, no valor de R$ 14.057,86 - 1600211546939, no valor de R$ 14.184,83 e 1600211554008, no valor de R$ 14.011,49";
    expect(cortarEmFrase(longa, 160)).toBe(
      "Objeto: reconhecimento de débito pelos serviços de telefonia fixa do lote II, referente ao Contrato SF/PS/DA/15/20.",
    );
  });
});

describe("travas sobre a classificação da IA", () => {
  const item = (x: Partial<ItemTriagem>): ItemTriagem => ({
    id: 1, categoria: "administrativo.outros", resumo: "r", envolve_sefaz: false, escalao: "nenhum", relevancia: "normal",
    unidades_sefaz: [], pessoas: [], total_pessoas: 0, empresas: [], valor_total: null, ...x,
  });

  it("substituição em ausências e impedimentos não é escalão", () => {
    const p = { id: 1, caminho: ["EXECUTIVO", "SECRETARIA DA SEGURANÇA PÚBLICA", "Portarias"], titulo: "ATO DO SECRETÁRIO",
      texto: "RESOLVE: designar FÁBIO, Coordenador Executivo, para substituir DANIEL, Chefe de Gabinete, em suas ausências e impedimentos." };
    expect(corrigirTriagem(item({ categoria: "pessoal.substituicao", escalao: "segundo" }), p).escalao).toBe("nenhum");
    // Nomeação continua valendo.
    const n = { ...p, texto: "resolve nomear FULANO para o cargo de Chefe de Gabinete" };
    expect(corrigirTriagem(item({ categoria: "pessoal.nomeacao", escalao: "segundo" }), n).escalao).toBe("segundo");
  });

  it("apostilamento de termo de fomento não é legislação fiscal", () => {
    const p = { id: 1, caminho: ["EXECUTIVO", "SECRETARIA DO TRABALHO, EMPREGO, RENDA E ESPORTE", "SUDESB", "Outros"],
      titulo: "Apostilamento 176-2026 FAFEB",
      texto: "Resumo do Termo de Apostilamento nº 176/2026 ao Termo de Fomento nº 101/2026. Com fundamento no art. 57 da Lei nº 13.019/2014, resolve a SUDESB apostilar o Plano de Trabalho." };
    expect(corrigirTriagem(item({ categoria: "fiscal.legislacao" }), p).categoria).toBe("contratacao.aditivo");
    expect(corrigirTriagem(item({ categoria: "financas.orcamento" }), { ...p, titulo: "Convênio 3", texto: "Termo de Convênio com dotação orçamentária" }).categoria)
      .toBe("contratacao.convenio");
  });

  it("isenção de imposto de renda de servidor é pessoal, não legislação fiscal", () => {
    const p = { id: 1, caminho: ["EXECUTIVO", "SECRETARIA DA ADMINISTRAÇÃO", "Portarias"], titulo: "Portaria Nº 01155305",
      texto: "resolve DEFERIR a isenção de imposto de renda por doença grave à servidora CHRISTINA, matrícula nº 123." };
    expect(corrigirTriagem(item({ categoria: "fiscal.legislacao" }), p).categoria).toBe("pessoal.remuneracao");
    // Norma de ICMS que cita matrícula de contribuinte continua fiscal.
    const icms = { ...p, texto: "Altera o RICMS e a matrícula de contribuintes do ICMS no cadastro." };
    expect(corrigirTriagem(item({ categoria: "fiscal.legislacao" }), icms).categoria).toBe("fiscal.legislacao");
  });

  it("decreto orçamentário que cita convênio como fonte continua em finanças", () => {
    const p = { id: 1, caminho: ["EXECUTIVO", "DECRETOS FINANCEIROS"], titulo: "DEC FINANCEIRO 146",
      texto: "DECRETO FINANCEIRO Nº 146\nAbre crédito suplementar com recursos de convênios." };
    expect(corrigirTriagem(item({ categoria: "financas.orcamento" }), p).categoria).toBe("financas.orcamento");
  });

  it("legislação fiscal sem tributo cai para administrativo; com tributo fica", () => {
    const sem = { id: 1, caminho: ["EXECUTIVO"], titulo: "DECRETO", texto: "Homologa situação de emergência no Município." };
    expect(corrigirTriagem(item({ categoria: "fiscal.legislacao" }), sem).categoria).toBe("administrativo.outros");
    const com = { ...sem, texto: "Altera a Instrução Normativa que fixa o PMPF para a antecipação do ICMS." };
    expect(corrigirTriagem(item({ categoria: "fiscal.legislacao" }), com).categoria).toBe("fiscal.legislacao");
  });
});

