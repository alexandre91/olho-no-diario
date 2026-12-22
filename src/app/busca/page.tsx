import type { Metadata } from "next";
import Link from "next/link";
import { CATEGORIAS, GRUPOS } from "@/lib/categorias";
import { buscarPublicacoes } from "@/lib/consultas";
import { dataCurta } from "@/lib/datas";
import { db } from "@/lib/db/conexao";
import { FiltroSchema } from "@/lib/filtro";

export const metadata: Metadata = { title: "Busca", robots: { index: false } };

type Busca = { q?: string; de?: string; ate?: string; orgao?: string; categoria?: string; sefaz?: string; pagina?: string };
const data = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined);

export default async function PaginaBusca({ searchParams }: { searchParams: Promise<Busca> }) {
  const p = await searchParams;
  const pagina = Math.max(1, Math.min(500, Number(p.pagina) || 1));
  const filtro = FiltroSchema.parse({
    orgaos: p.orgao ? [p.orgao.slice(0, 200)] : [],
    categorias: p.categoria ? [p.categoria.slice(0, 60)] : [],
    envolve_sefaz: p.sefaz === "1" ? true : null,
  });
  const temBusca = Boolean(p.q || p.de || p.ate || p.orgao || p.categoria || p.sefaz);
  const r = temBusca
    ? await buscarPublicacoes(db(), { q: p.q?.slice(0, 300), de: data(p.de), ate: data(p.ate), filtro, pagina })
    : await buscarPublicacoes(db(), { pagina, porPagina: 20 });
  const link = (n: number) => `/busca?${new URLSearchParams({ ...(p as Record<string, string>), pagina: String(n) })}`;

  return (
    <>
      <h1>Busca no Diário Oficial</h1>
      <form method="get">
        <div className="linha">
          <input type="search" name="q" defaultValue={p.q} placeholder='Ex.: "Maria da Silva" ou nomeação diretor' aria-label="Termos" />
          <button type="submit">Buscar</button>
        </div>
        <details open={Boolean(p.de || p.ate || p.orgao || p.categoria || p.sefaz)} style={{ marginTop: 10 }}>
          <summary>Mais filtros</summary>
          <div className="grade">
            <div>
              <label htmlFor="de">De</label>
              <input id="de" type="date" name="de" defaultValue={p.de} />
            </div>
            <div>
              <label htmlFor="ate">Até</label>
              <input id="ate" type="date" name="ate" defaultValue={p.ate} />
            </div>
            <div>
              <label htmlFor="orgao">Órgão</label>
              <input id="orgao" type="text" name="orgao" defaultValue={p.orgao} placeholder="SECRETARIA DA FAZENDA" />
            </div>
            <div>
              <label htmlFor="categoria">Tipo de ato</label>
              <select id="categoria" name="categoria" defaultValue={p.categoria ?? ""}>
                <option value="">Qualquer</option>
                {Object.entries(GRUPOS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v} (todos)
                  </option>
                ))}
                {Object.entries(CATEGORIAS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <label style={{ fontWeight: 400 }}>
            <input type="checkbox" name="sefaz" value="1" defaultChecked={p.sefaz === "1"} /> Só o que envolve a SEFAZ
          </label>
        </details>
      </form>
      <p className="suave pequeno" style={{ marginTop: 16 }}>
        {temBusca ? `${r.total} resultados` : "Publicações mais recentes"}. Use aspas para frase exata; acentos e maiúsculas são
        ignorados.
      </p>
      {r.itens.map((i) => (
        <div key={i.id} className="item">
          <Link className="titulo" href={`/publicacoes/${i.id}`}>
            {i.resumo ?? i.titulo}
          </Link>
          <div className="meta">
            {dataCurta(i.data)} · {i.caminho.slice(0, 3).join(" › ")}
          </div>
          {i.trecho && <div className="trecho suave">{i.trecho}</div>}
        </div>
      ))}
      <div className="paginacao">
        {pagina > 1 && <Link href={link(pagina - 1)}>← Anteriores</Link>}
        {pagina * r.por_pagina < r.total && <Link href={link(pagina + 1)}>Próximos →</Link>}
      </div>
    </>
  );
}
