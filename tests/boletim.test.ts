import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { tituloDeExibicao, unidadeDoEdital } from "@/lib/apresentacao";
import { comporBoletim, type Redator } from "@/lib/boletins/compor";
import { BOLETINS_PRONTOS } from "@/lib/boletins/prontos";
import type { Db } from "@/lib/db/conexao";
import { importarEdicao } from "@/lib/db/importar";
import { type ClassificadorLote, type ItemTriagem, montarLotes, triarEdicoes } from "@/lib/ia/triagem";
import { bancoDeTeste, edicaoDeTeste } from "./apoio";

let db: Db;
beforeAll(async () => {
  db = await bancoDeTeste();
  await importarEdicao(db, edicaoDeTeste());
});
afterAll(async () => {
  await db.fechar();
});

/** Classificador falso: decide pela pasta e pelo título, como faria o modelo nas amostras. */
const classificadorFalso: ClassificadorLote = async (pubs) =>
  pubs.map((p): ItemTriagem => {
    const caminho = p.caminho.join(" ").toUpperCase();
    const sefaz = caminho.includes("FAZENDA");
    let categoria: ItemTriagem["categoria"] = "administrativo.outros";
    if (/Edital/i.test(p.titulo) && sefaz) categoria = "fiscal.intimacao";
    else if (p.id === 1377672) categoria = "pessoal.pericia";
    else if (p.id === 1377907) categoria = "pessoal.selecao";
    else if (p.id === 1377875) categoria = "normativo.portaria";
    else if (caminho.includes("DISPENSA")) categoria = "contratacao.dispensa";
    else if (caminho.includes("RECONHECIMENTO DE DÉBITO")) categoria = "contratacao.pagamento";
    else if (caminho.startsWith("LICITAÇÕES")) categoria = "contratacao.contrato";
    else if (p.id === 1378023) categoria = "pessoal.nomeacao";
    else if (p.id === 1377910) categoria = "fiscal.legislacao"; // erro típico do modelo, corrigido pelas travas
    return {
      id: p.id,
      categoria,
      resumo: `Resumo de ${p.titulo}`,
      envolve_sefaz: sefaz,
      escalao: p.id === 1378023 ? "segundo" : "nenhum",
      relevancia: p.id === 1377866 ? "destaque" : p.id === 1378023 ? "relevante" : "normal",
      unidades_sefaz: [],
      pessoas: p.id === 1377672 ? [{ nome: "ROSAMARIA BARREIROS FERNANDEZ", cargo: null, orgao: "SEFAZ", movimento: "perícia" }] : [],
      total_pessoas: p.id === 1377672 ? 1 : 0,
      empresas: [],
      valor_total: p.id === 1377866 ? 4243300 : null,
    };
  });

describe("triagem", () => {
  it("monta lotes respeitando tamanho", () => {
    const pubs = Array.from({ length: 30 }, (_, i) => ({ id: i, caminho: [], titulo: "", texto: "x".repeat(3000) }));
    const lotes = montarLotes(pubs);
    expect(lotes.flat()).toHaveLength(30);
    expect(Math.max(...lotes.map((l) => l.length))).toBeLessThanOrEqual(12);
    expect(lotes.length).toBeGreaterThan(3);
  });

  it("tria a edição: municípios por regra, o resto pelo classificador; refaz os pulados", async () => {
    let chamadas = 0;
    const pulaUm: ClassificadorLote = async (pubs, uso) => {
      chamadas++;
      const r = await classificadorFalso(pubs, uso);
      return pubs.length > 2 ? [...r.slice(1), r[1]] : r; // o "modelo" pula o primeiro de cada lote e repete o segundo
    };
    const r = await triarEdicoes(db, [23035], { classificar: pulaUm });
    expect(r.porRegra).toBe(27); // 26 de municípios + 1 particular
    expect(r.triadas).toBe(478 - 27);
    expect(r.falhas).toEqual([]);
    expect(chamadas).toBeGreaterThan(30);
    const [{ n }] = await db.query<{ n: number }>("select count(*)::int as n from enriquecimentos");
    expect(n).toBe(478);
    // As travas por regra valem sobre a resposta do modelo: o decreto de emergência não vira norma tributária.
    const [d] = await db.query<{ categoria: string }>("select categoria from enriquecimentos where publicacao_id = 1377910");
    expect(d.categoria).not.toBe("fiscal.legislacao");
    // Rodar de novo não refaz nada.
    const r2 = await triarEdicoes(db, [23035], { classificar: classificadorFalso });
    expect(r2.triadas + r2.porRegra).toBe(0);
  });
});

describe("composição do Boletim SEFAZ", () => {
  const sefaz = BOLETINS_PRONTOS.find((b) => b.slug === "sefaz")!;

  it("ignora ato de outro órgão que a IA marcou como da SEFAZ sem indício no texto", async () => {
    const [alvo] = await db.query<{ id: number; categoria: string }>(
      `select p.id, e.categoria from publicacoes p join enriquecimentos e on e.publicacao_id = p.id
       where p.edicao_id = 23035 and p.caderno = 'EXECUTIVO' and p.orgao <> 'SECRETARIA DA FAZENDA'
         and p.texto !~* 'fazenda|sefaz' order by p.id limit 1`,
    );
    await db.query("update enriquecimentos set envolve_sefaz = true, categoria = 'pessoal.licenca' where publicacao_id = $1", [
      alvo.id,
    ]);
    const c = await comporBoletim(db, sefaz, "2026-12-22", [23035]);
    expect(c.secoes.flatMap((x) => x.itens).map((i) => i.id)).not.toContain(alvo.id);
    await db.query("update enriquecimentos set envolve_sefaz = false, categoria = $2 where publicacao_id = $1", [
      alvo.id,
      alvo.categoria,
    ]);
  });

  it("distribui as publicações nas seções, sem repetir", async () => {
    const c = await comporBoletim(db, sefaz, "2026-12-22", [23035]);
    const secao = (id: string) => c.secoes.find((s) => s.id === id)!;
    expect(secao("contratacoes").itens.map((i) => i.id).sort()).toEqual([1377866, 1377893]);
    expect(secao("pessoal").grupos?.map((g) => g.rotulo)).toEqual(["Perícias médicas", "Seleções, concursos e REDA"]);
    expect(secao("pessoal").grupos?.[0].itens[0].pessoas).toEqual(["ROSAMARIA BARREIROS FERNANDEZ"]);
    expect(secao("normas").itens.map((i) => i.id)).toEqual([1377875]);
    expect(secao("intimacoes").contagem).toEqual([
      { rotulo: "CCRED NORTE", n: 1 },
      { rotulo: "IFMT SUL", n: 1 },
      { rotulo: "INFAZ CENTRO SUL", n: 1 },
    ]);
    expect(secao("escalao").itens.map((i) => i.id)).toEqual([1378023]);
    const ids = c.secoes.flatMap((s) => s.itens.map((i) => i.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(c.redacao).toBe("regras");
    expect(c.destaques.map((d) => d.id)).toEqual([1377866, 1378023]);
    expect(c.edicoes[0]).toMatchObject({ id: 23035, numero: 24544 });
  });

  it("usa a redação da IA quando disponível e ignora ids estranhos", async () => {
    const redator: Redator = async (_b, secoes) => ({
      destaques: [
        { id: 1377866, manchete: "SEFAZ contrata Gartner", texto: "R$ 4,24 mi." },
        { id: 999, manchete: "Inventado", texto: "x" },
      ],
      resumos: new Map(secoes.flatMap((s) => s.itens).map((i) => [i.id, `IA: ${i.id}`])),
    });
    const c = await comporBoletim(db, sefaz, "2026-12-22", [23035], { redator });
    expect(c.redacao).toBe("ia");
    expect(c.destaques).toEqual([
      {
        id: 1377866,
        manchete: "SEFAZ contrata Gartner",
        texto: "R$ 4,24 mi.",
        url: "https://dool.egba.ba.gov.br/apifront/portal/edicoes/publicacoes_ver_conteudo/1377866",
      },
    ]);
    expect(c.secoes[0].itens[0].resumo).toMatch(/^IA: /);
  });

  it("se a IA falhar, mantém os resumos da triagem", async () => {
    const quebrado: Redator = async () => {
      throw new Error("sem crédito");
    };
    const c = await comporBoletim(db, sefaz, "2026-12-22", [23035], { redator: quebrado });
    expect(c.redacao).toBe("regras");
    expect(c.secoes[0].itens[0].resumo).toMatch(/^Resumo de /);
  });
});

describe("apresentação", () => {
  it("troca título de arquivo pela linha do ato", () => {
    expect(
      tituloDeExibicao(
        "Integracao_RHBAHIA_Z501154802_202601300367",
        "Portaria Nº 01154802 de 20 de Dezembro de 2026\nO(A) Diretor Geral…",
      ),
    ).toBe("Portaria Nº 01154802 de 20 de Dezembro de 2026");
    expect(tituloDeExibicao("INSTR", "INSTRUÇÃO NORMATIVA Nº07/2026\nAltera os itens")).toBe(
      "INSTRUÇÃO NORMATIVA Nº07/2026",
    );
    expect(tituloDeExibicao("Seleção Direta BID 03.2026 - GARTNER", "RESUMO DA SELEÇÃO DIRETA - BID Nº 03/2026 - PROCESSO ADMINISTRATIVO SEI n°: 013.16550.2026.0067746-97; Contratante: Estado da Bahia/SEFAZ; Contratada: GARTNER")).toBe(
      "Seleção Direta BID 03.2026 - GARTNER",
    );
  });

  it("extrai a unidade do edital", () => {
    expect(unidadeDoEdital("M1 (INFAZ CENTRO SUL) Edital 06 Carlos", "", [])).toBe("INFAZ CENTRO SUL");
    expect(unidadeDoEdital("Edital 3", "x\nINSPETORIA FAZENDÁRIA DE VAREJO\n", [])).toBe("INSPETORIA FAZENDÁRIA DE VAREJO");
  });
});
