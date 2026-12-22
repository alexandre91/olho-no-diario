import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/conexao";
import { aplicarRetencao, importarEdicao } from "@/lib/db/importar";
import { migrar } from "@/lib/db/migrar";
import { hashTexto } from "@/lib/doe/publicacao";
import { bancoDeTeste, edicaoDeTeste } from "./apoio";

let db: Db;
beforeAll(async () => {
  db = await bancoDeTeste();
});
afterAll(async () => {
  await db.fechar();
});

describe("banco", () => {
  it("migrar é idempotente", async () => {
    expect(await migrar(db)).toEqual([]);
  });

  it("importa a edição com caminho, caderno e órgão", async () => {
    const r = await importarEdicao(db, edicaoDeTeste());
    expect(r).toEqual({ publicacoes: 478, alteradas: 0 });
    const [p] = await db.query<{ caminho: string[]; caderno: string; orgao: string; data: unknown }>(
      "select caminho, caderno, orgao, data::text as data from publicacoes where id = 1377672",
    );
    expect(p.caminho).toEqual(["EXECUTIVO", "SECRETARIA DA FAZENDA", "Diretoria Administrativa", "Portarias"]);
    expect(p.caderno).toBe("EXECUTIVO");
    expect(p.orgao).toBe("SECRETARIA DA FAZENDA");
    expect(p.data).toBe("2026-12-22");
  });

  it("busca sem acento encontra texto acentuado", async () => {
    const r = await db.query<{ id: number }>(
      "select id from publicacoes where busca @@ websearch_to_tsquery('portuguese', $1) order by id",
      ["pericia rosamaria"],
    );
    expect(r.map((x) => x.id)).toEqual([1377672]);
    const g = await db.query<{ id: number }>(
      "select id from publicacoes where busca @@ websearch_to_tsquery('portuguese', $1)",
      ['"gartner do brasil"'],
    );
    expect(g.map((x) => x.id)).toEqual([1377866]);
  });

  it("reimportar com texto alterado invalida a triagem", async () => {
    await db.query(
      `insert into enriquecimentos (publicacao_id, hash_texto, modelo, versao, categoria, resumo)
       select id, hash, 'teste', 1, 'pessoal.pericia', 'x' from publicacoes where id in (1377672, 1377910)`,
    );
    const ec = edicaoDeTeste();
    const alvo = ec.publicacoes.find((p) => p.id === 1377910)!;
    alvo.texto += "\nRetificação.";
    alvo.hash = hashTexto(alvo.texto);
    expect(await importarEdicao(db, ec)).toEqual({ publicacoes: 478, alteradas: 1 });
    const restantes = await db.query<{ publicacao_id: number }>("select publicacao_id from enriquecimentos");
    expect(restantes.map((x) => x.publicacao_id)).toEqual([1377672]);
  });

  it("retenção apaga edições antigas em cascata", async () => {
    expect(await aplicarRetencao(db, 100_000)).toBe(0);
    await db.query("update edicoes set data = current_date - 400");
    expect(await aplicarRetencao(db, 365)).toBe(1);
    const [{ n }] = await db.query<{ n: number }>("select count(*)::int as n from publicacoes");
    expect(n).toBe(0);
  });
});
