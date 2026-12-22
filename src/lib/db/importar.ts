import { orgaoDoCaminho } from "../categorias";
import type { EdicaoColetada } from "../doe/tipos";
import { textoDeBusca } from "../texto";
import type { Db } from "./conexao";

const LOTE = 100;

/** Grava (ou atualiza) uma edição coletada e suas publicações. Publicações com texto alterado perdem a triagem. */
export async function importarEdicao(db: Db, ec: EdicaoColetada): Promise<{ publicacoes: number; alteradas: number }> {
  const e = ec.edicao;
  return db.transacao(async (tx) => {
    await tx.query(
      `insert into edicoes (id, data, numero, suplemento, tipo, paginas, coletada_em, total_publicacoes, falhas)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       on conflict (id) do update set
         data = excluded.data, numero = excluded.numero, suplemento = excluded.suplemento, tipo = excluded.tipo,
         paginas = excluded.paginas, coletada_em = excluded.coletada_em,
         total_publicacoes = excluded.total_publicacoes, falhas = excluded.falhas`,
      [e.id, e.data, e.numero, e.suplemento, e.tipo, e.paginas, ec.coletadaEm, ec.publicacoes.length, ec.falhas.length],
    );

    let alteradas = 0;
    for (let i = 0; i < ec.publicacoes.length; i += LOTE) {
      const lote = ec.publicacoes.slice(i, i + LOTE).map((p) => ({
        id: p.id,
        edicao_id: e.id,
        data: e.data,
        ordem: p.ordem,
        data_id: p.dataId,
        protocolo: p.protocolo,
        titulo: p.titulo,
        caminho: p.caminho,
        caderno: p.caminho[0] ?? "",
        orgao: orgaoDoCaminho(p.caminho),
        texto: p.texto,
        hash: p.hash,
        busca_a: textoDeBusca([p.titulo, ...p.caminho]),
        busca_b: textoDeBusca([p.texto]),
      }));
      const r = await tx.query<{ alterada: boolean }>(
        `with novas as (
           select * from jsonb_to_recordset($1::text::jsonb) as r(
             id int, edicao_id int, data date, ordem int, data_id int, protocolo text, titulo text,
             caminho jsonb, caderno text, orgao text, texto text, hash text, busca_a text, busca_b text)
         ),
         antes as (
           select p.id, p.hash from publicacoes p join novas n on n.id = p.id
         ),
         gravadas as (
           insert into publicacoes (id, edicao_id, data, ordem, data_id, protocolo, titulo, caminho, caderno, orgao,
                                    texto, hash, busca)
           select id, edicao_id, data, ordem, data_id, protocolo, titulo,
                  array(select jsonb_array_elements_text(caminho)), caderno, orgao, texto, hash,
                  setweight(to_tsvector('portuguese', busca_a), 'A') || setweight(to_tsvector('portuguese', busca_b), 'B')
           from novas
           on conflict (id) do update set
             edicao_id = excluded.edicao_id, data = excluded.data, ordem = excluded.ordem, data_id = excluded.data_id,
             protocolo = excluded.protocolo, titulo = excluded.titulo, caminho = excluded.caminho,
             caderno = excluded.caderno, orgao = excluded.orgao, texto = excluded.texto, hash = excluded.hash,
             busca = excluded.busca
           returning id, hash
         )
         select (a.hash is not null and a.hash <> g.hash) as alterada
         from gravadas g left join antes a on a.id = g.id`,
        [JSON.stringify(lote)],
      );
      alteradas += r.filter((x) => x.alterada).length;
    }
    if (alteradas) {
      await tx.query(
        `delete from enriquecimentos en using publicacoes p
         where p.id = en.publicacao_id and p.edicao_id = $1 and en.hash_texto <> p.hash`,
        [e.id],
      );
    }
    return { publicacoes: ec.publicacoes.length, alteradas };
  });
}

/** Remove do banco publicações mais antigas que a retenção (o arquivo completo continua no repositório de dados). */
export async function aplicarRetencao(db: Db, dias: number): Promise<number> {
  const r = await db.query<{ n: number }>(
    `with apagadas as (delete from edicoes where data < current_date - $1::int returning id)
     select count(*)::int as n from apagadas`,
    [dias],
  );
  return r[0]?.n ?? 0;
}
