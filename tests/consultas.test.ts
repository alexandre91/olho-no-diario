import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as getEdicao } from "@/app/api/v1/edicoes/[id]/route";
import { GET as getEdicoes } from "@/app/api/v1/edicoes/route";
import { GET as getPublicacao } from "@/app/api/v1/publicacoes/[id]/route";
import { GET as getPublicacoes } from "@/app/api/v1/publicacoes/route";
import { buscarPublicacoes, obterEdicao, obterPublicacao, trecho } from "@/lib/consultas";
import { type Db, usarDb } from "@/lib/db/conexao";
import { importarEdicao } from "@/lib/db/importar";
import { descreverFiltro, type Filtro, FiltroSchema } from "@/lib/filtro";
import { consumirLimite } from "@/lib/limite";
import { bancoDeTeste, edicaoDeTeste } from "./apoio";

let db: Db;
beforeAll(async () => {
  db = await bancoDeTeste();
  await importarEdicao(db, edicaoDeTeste());
  await db.query(
    `insert into enriquecimentos (publicacao_id, hash_texto, modelo, versao, categoria, resumo, envolve_sefaz, escalao)
     select id, hash, 'teste', 1,
       case id when 1377672 then 'pessoal.pericia' when 1377866 then 'contratacao.dispensa' else 'normativo.decreto' end,
       'resumo ' || id, id in (1377672, 1377866), case id when 1377910 then 1 end
     from publicacoes where id in (1377672, 1377866, 1377910)`,
  );
  usarDb(db);
});
afterAll(async () => {
  usarDb(null);
  await db.fechar();
});

const f = (x: Partial<Filtro>) => FiltroSchema.parse(x);
const ids = async (x: Partial<Filtro>) =>
  (await buscarPublicacoes(db, { filtro: f(x), porPagina: 100 })).itens.map((i) => i.id).sort();

describe("filtros", () => {
  it("por órgão, sem depender de acento ou caixa", async () => {
    const r = await ids({ orgaos: ["Secretaria da Fazenda"] });
    expect(r).toEqual([1377650, 1377670, 1377672, 1377680, 1377866, 1377875, 1377893, 1377907]);
  });

  it("por trecho do caminho (unidade, tipo de ato)", async () => {
    expect(await ids({ orgaos: ["SECRETARIA DA FAZENDA"], caminho_contem: ["diretoria administrativa"] })).toEqual([
      1377672,
    ]);
    expect(await ids({ caminho_contem: ["Dispensa de licitacao"], orgaos: ["secretaria da fazenda"] })).toEqual([
      1377866,
    ]);
  });

  it("por categoria (grupo ou exata) e escalão", async () => {
    expect(await ids({ categorias: ["pessoal"] })).toEqual([1377672]);
    expect(await ids({ categorias: ["contratacao.dispensa", "pessoal.pericia"] })).toEqual([1377672, 1377866]);
    expect(await ids({ escalao_max: 2 })).toEqual([1377910]);
  });

  it("por termos: frase, alternativas e exclusão", async () => {
    expect(await ids({ termos_todos: ["Rosamaria Barreiros"] })).toEqual([1377672]);
    expect(await ids({ termos_algum: ["gartner", "rosamaria"] })).toEqual([1377672, 1377866]);
    expect(await ids({ termos_algum: ["gartner", "rosamaria"], termos_nenhum: ["perícia"] })).toEqual([1377866]);
  });

  it("envolve_sefaz usa a triagem ou, sem ela, o órgão e o texto", async () => {
    const r = await ids({ envolve_sefaz: true });
    expect(r).toContain(1377672); // triado como SEFAZ
    expect(r).toContain(1377875); // sem triagem, órgão SEFAZ
    expect(r).not.toContain(1377910); // triado como não SEFAZ
  });

  it("descreve o filtro em português", () => {
    expect(descreverFiltro(f({ categorias: ["pessoal.nomeacao", "pessoal.exoneracao"], escalao_max: 2 }))).toBe(
      "Publicações nomeação ou designação para cargo ou função ou exoneração ou dispensa de cargo ou função, do 1º ou 2º escalão",
    );
    expect(descreverFiltro(f({ termos_algum: ["GEINI", "Gerência de Inteligência"] }))).toBe(
      "Publicações citando “GEINI” ou “Gerência de Inteligência”",
    );
  });
});

describe("consultas", () => {
  it("busca livre com trecho em volta do termo", async () => {
    const r = await buscarPublicacoes(db, { q: "homologado decreto municipal ibipitanga" });
    expect(r.total).toBe(1);
    expect(r.itens[0].id).toBe(1377910);
    expect(r.itens[0].trecho).toMatch(/Ibipitanga/);
  });

  it("obtém edição e publicação completa", async () => {
    const e = await obterEdicao(db, 23035);
    expect(e?.publicacoes).toHaveLength(478);
    expect(e?.url_doe).toBe("https://dool.egba.ba.gov.br/ver-html/23035/#e:23035");
    const p = await obterPublicacao(db, 1377672);
    expect(p?.categoria).toBe("pessoal.pericia");
    expect(p?.texto).toContain("ROSAMARIA");
    expect(p?.pessoas).toEqual([]);
    expect(await obterPublicacao(db, 1)).toBeNull();
  });

  it("trecho sem termo pega o começo e corta em palavra", () => {
    expect(trecho("um dois três quatro", [], 9)).toBe("um dois …");
    expect(trecho("Convoca para Perícia presencial o servidor", ["pericia"], 30)).toMatch(/Perícia/);
  });

  it("limite por janela", async () => {
    const a = await consumirLimite(db, "teste", 2, 60);
    const b = await consumirLimite(db, "teste", 2, 60);
    const c = await consumirLimite(db, "teste", 2, 60);
    expect([a.ok, b.ok, c.ok]).toEqual([true, true, false]);
  });
});

describe("API /api/v1", () => {
  const pedido = (url: string, ip = "10.0.0.1") =>
    new Request(`http://localhost${url}`, { headers: { "x-real-ip": ip } });

  it("lista edições e abre uma edição", async () => {
    const r = await getEdicoes(pedido("/api/v1/edicoes?de=2026-12-01"));
    expect(r.status).toBe(200);
    expect(r.headers.get("access-control-allow-origin")).toBe("*");
    const corpo = await r.json();
    expect(corpo.edicoes[0].id).toBe(23035);
    const e = await getEdicao(pedido("/api/v1/edicoes/23035"), { params: Promise.resolve({ id: "23035" }) });
    expect((await e.json()).publicacoes).toHaveLength(478);
    const nada = await getEdicao(pedido("/api/v1/edicoes/1"), { params: Promise.resolve({ id: "1" }) });
    expect(nada.status).toBe(404);
  });

  it("busca publicações com parâmetros simples", async () => {
    const r = await getPublicacoes(pedido("/api/v1/publicacoes?q=gartner&orgao=Secretaria%20da%20Fazenda"));
    const corpo = await r.json();
    expect(corpo.total).toBe(1);
    expect(corpo.itens[0].url_doe).toBe(
      "https://dool.egba.ba.gov.br/apifront/portal/edicoes/publicacoes_ver_conteudo/1377866",
    );
    const ruim = await getPublicacoes(pedido("/api/v1/publicacoes?de=22-12-2026"));
    expect(ruim.status).toBe(400);
  });

  it("publicação por id", async () => {
    const r = await getPublicacao(pedido("/api/v1/publicacoes/1377866"), {
      params: Promise.resolve({ id: "1377866" }),
    });
    expect((await r.json()).texto).toContain("GARTNER");
  });

  it("devolve 429 ao passar do limite", async () => {
    let ultimo = 0;
    for (let i = 0; i < 62; i++) {
      ultimo = (await getEdicoes(pedido("/api/v1/edicoes", "10.9.9.9"))).status;
    }
    expect(ultimo).toBe(429);
  });
});
