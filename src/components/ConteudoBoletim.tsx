import Link from "next/link";
import { formatarValor, numeroEdicao, resumoUtil } from "@/lib/apresentacao";
import type { ConteudoBoletim, ItemBoletim } from "@/lib/boletins/tipos";
import { dataCurta } from "@/lib/datas";

function Item({ i, comNomes }: { i: ItemBoletim; comNomes: boolean }) {
  const resto = (i.total_pessoas ?? 0) - (i.pessoas?.length ?? 0);
  return (
    <div className="item">
      <a className="titulo" href={i.url} target="_blank" rel="noopener">
        {i.titulo}
      </a>{" "}
      <Link href={`/publicacoes/${i.id}`} className="pequeno">
        (ler aqui)
      </Link>
      {resumoUtil(i) && <div>{resumoUtil(i)}</div>}
      {comNomes && i.pessoas?.length ? (
        <div className="nomes">
          <strong>Nomes:</strong> {i.pessoas.join("; ")}
          {resto > 0 ? ` e mais ${resto}` : ""}
        </div>
      ) : null}
      <div className="meta">
        {[i.orgao === "GOVERNADOR" ? "Governador" : i.orgao, i.valor ? formatarValor(i.valor) : null]
          .filter(Boolean)
          .join(" · ")}
      </div>
    </div>
  );
}

export function VisaoConteudo({ c }: { c: ConteudoBoletim }) {
  return (
    <div>
      <p className="suave pequeno">
        Edições do DOE:{" "}
        {c.edicoes.map((e, n) => (
          <span key={e.id}>
            {n > 0 && ", "}
            <a href={e.url} target="_blank" rel="noopener">
              nº {numeroEdicao(e.numero)}
              {e.suplemento ? " (suplemento)" : ""} de {dataCurta(e.data)}
            </a>
          </span>
        ))}
        {c.redacao === "ia" ? " · resumos com apoio de IA" : ""}
      </p>
      {c.total_itens === 0 && <p className="caixa">Nada para este boletim nas edições do dia.</p>}
      {c.destaques.length > 0 && (
        <section className="destaques">
          <h2>Destaques</h2>
          {c.destaques.map((d) => (
            <p key={d.id}>
              <a href={d.url} target="_blank" rel="noopener">
                {d.manchete}
              </a>
              <br />
              {d.texto}
            </p>
          ))}
        </section>
      )}
      {c.secoes
        .filter((s) => s.total > 0)
        .map((s) => (
          <section key={s.id} id={s.id} className="secao-boletim">
            <h2>
              {s.titulo} <span className="suave">({s.total})</span>
            </h2>
            {s.modo === "contagem" && s.contagem && (
              <p>
                {s.contagem.map((x, n) => (
                  <span key={x.rotulo}>
                    {n > 0 && ", "}
                    {x.rotulo} ({x.n})
                  </span>
                ))}
              </p>
            )}
            {s.modo === "pessoal" && s.grupos
              ? s.grupos.map((g) => (
                  <div key={g.rotulo} className="grupo">
                    <h3>
                      {g.rotulo} ({g.itens.length})
                    </h3>
                    {g.itens.map((i) => (
                      <Item key={i.id} i={i} comNomes />
                    ))}
                  </div>
                ))
              : s.itens.map((i) => <Item key={i.id} i={i} comNomes={false} />)}
            {s.itens.length < s.total && (
              <p className="suave pequeno">Mostrando {s.itens.length} de {s.total}.</p>
            )}
          </section>
        ))}
    </div>
  );
}
