import { randomBytes } from "node:crypto";
import type { Db } from "../db/conexao";
import { BOLETINS_PRONTOS } from "./prontos";
import { type ConteudoBoletim, type Secao, SecoesSchema } from "./tipos";

export type Boletim = {
  id: number;
  slug: string;
  titulo: string;
  descricao: string;
  tipo: "editorial" | "filtro";
  secoes: Secao[];
  dono_id: number | null;
  pessoal: boolean;
  destaque: boolean;
  oculto: boolean;
  assinantes?: number;
};

const COLUNAS = "b.id, b.slug, b.titulo, b.descricao, b.tipo, b.secoes, b.dono_id, b.pessoal, b.destaque, b.oculto";

/** Cria ou atualiza os boletins prontos (Boletim SEFAZ, 1º e 2º escalão). */
export async function garantirBoletinsProntos(db: Db): Promise<void> {
  for (const b of BOLETINS_PRONTOS) {
    await db.query(
      `insert into boletins (slug, titulo, descricao, tipo, secoes, destaque)
       values ($1, $2, $3, $4, $5::text::jsonb, true)
       on conflict (slug) do update set titulo = excluded.titulo, descricao = excluded.descricao,
         tipo = excluded.tipo, secoes = excluded.secoes, atualizado_em = now()`,
      [b.slug, b.titulo, b.descricao, b.tipo, JSON.stringify(b.secoes)],
    );
  }
}

export async function boletimPorSlug(db: Db, slug: string): Promise<Boletim | null> {
  const [b] = await db.query<Boletim>(`select ${COLUNAS} from boletins b where slug = $1`, [slug]);
  return b ?? null;
}

export async function boletimPorId(db: Db, id: number): Promise<Boletim | null> {
  const [b] = await db.query<Boletim>(`select ${COLUNAS} from boletins b where id = $1`, [id]);
  return b ?? null;
}

/** Catálogo público: prontos e os destacados pelo administrador. */
export async function catalogo(db: Db): Promise<Boletim[]> {
  return db.query<Boletim>(
    `select ${COLUNAS}, (select count(*)::int from assinaturas a where a.boletim_id = b.id) as assinantes
     from boletins b where b.destaque and not b.oculto and not b.pessoal
     order by b.dono_id is not null, b.id`,
  );
}

export async function boletinsDoDono(db: Db, perfilId: number): Promise<Boletim[]> {
  return db.query<Boletim>(
    `select ${COLUNAS}, (select count(*)::int from assinaturas a where a.boletim_id = b.id) as assinantes
     from boletins b where b.dono_id = $1 order by b.pessoal desc, b.criado_em`,
    [perfilId],
  );
}

export async function assinaturasDoPerfil(db: Db, perfilId: number): Promise<Boletim[]> {
  return db.query<Boletim>(
    `select ${COLUNAS} from assinaturas a join boletins b on b.id = a.boletim_id
     where a.perfil_id = $1 order by b.pessoal desc, b.id`,
    [perfilId],
  );
}

export async function assinar(db: Db, perfilId: number, boletimId: number): Promise<void> {
  await db.query(
    "insert into assinaturas (perfil_id, boletim_id) values ($1, $2) on conflict do nothing",
    [perfilId, boletimId],
  );
}

export async function cancelarAssinatura(db: Db, perfilId: number, boletimId: number): Promise<void> {
  await db.query("delete from assinaturas where perfil_id = $1 and boletim_id = $2", [perfilId, boletimId]);
}

/** Cria (sem id) ou altera (com id, só do próprio dono) um boletim ou alerta. */
export async function salvarBoletim(
  db: Db,
  dados: { id?: number; donoId: number; titulo: string; descricao: string; secoes: unknown; pessoal: boolean },
): Promise<Boletim> {
  const secoes = SecoesSchema.parse(dados.secoes);
  const titulo = dados.titulo.trim().slice(0, 120) || "Sem título";
  const descricao = dados.descricao.trim().slice(0, 600);
  if (dados.id) {
    const [b] = await db.query<Boletim>(
      `update boletins b set titulo = $3, descricao = $4, secoes = $5::text::jsonb, pessoal = $6, atualizado_em = now()
       where b.id = $1 and b.dono_id = $2 returning ${COLUNAS}`,
      [dados.id, dados.donoId, titulo, descricao, JSON.stringify(secoes), dados.pessoal],
    );
    if (!b) throw new Error("Boletim não encontrado.");
    return b;
  }
  const slug = `${dados.pessoal ? "a" : "b"}-${randomBytes(6).toString("base64url").toLowerCase().replace(/[^a-z0-9]/g, "x")}`;
  const [b] = await db.query<Boletim>(
    `insert into boletins as b (slug, titulo, descricao, tipo, secoes, dono_id, pessoal)
     values ($1, $2, $3, 'filtro', $4::text::jsonb, $5, $6) returning ${COLUNAS}`,
    [slug, titulo, descricao, JSON.stringify(secoes), dados.donoId, dados.pessoal],
  );
  await assinar(db, dados.donoId, b.id);
  return b;
}

export async function apagarBoletim(db: Db, id: number, donoId: number): Promise<void> {
  await db.query("delete from boletins where id = $1 and dono_id = $2", [id, donoId]);
}

export async function moderarBoletim(
  db: Db,
  id: number,
  campos: { destaque?: boolean; oculto?: boolean },
): Promise<void> {
  await db.query(
    `update boletins set destaque = coalesce($2, destaque), oculto = coalesce($3, oculto), atualizado_em = now()
     where id = $1 and dono_id is not null`,
    [id, campos.destaque ?? null, campos.oculto ?? null],
  );
}

export async function boletinsCompartilhados(db: Db): Promise<(Boletim & { dono_email: string | null })[]> {
  return db.query(
    `select ${COLUNAS}, p.email as dono_email,
       (select count(*)::int from assinaturas a where a.boletim_id = b.id) as assinantes
     from boletins b left join perfis p on p.id = b.dono_id
     where b.dono_id is not null and not b.pessoal order by b.criado_em desc`,
  );
}

export async function gravarEdicaoBoletim(db: Db, boletimId: number, conteudo: ConteudoBoletim): Promise<void> {
  await db.query(
    `insert into edicoes_boletim (boletim_id, data, conteudo, total_itens) values ($1, $2, $3::text::jsonb, $4)
     on conflict (boletim_id, data) do update set conteudo = excluded.conteudo, total_itens = excluded.total_itens,
       gerado_em = now()`,
    [boletimId, conteudo.data, JSON.stringify(conteudo), conteudo.total_itens],
  );
}

export async function edicaoDoBoletim(db: Db, boletimId: number, data: string): Promise<ConteudoBoletim | null> {
  const [r] = await db.query<{ conteudo: ConteudoBoletim }>(
    "select conteudo from edicoes_boletim where boletim_id = $1 and data = $2",
    [boletimId, data],
  );
  return r?.conteudo ?? null;
}

export async function datasDoBoletim(db: Db, boletimId: number, limite = 60): Promise<{ data: string; total_itens: number }[]> {
  return db.query(
    `select data::text as data, total_itens from edicoes_boletim where boletim_id = $1 order by data desc limit $2`,
    [boletimId, limite],
  );
}
