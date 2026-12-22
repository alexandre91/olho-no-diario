import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { Db } from "./conexao";

export const PASTA_MIGRACOES = path.join(process.cwd(), "db", "migracoes");

/** Aplica, em ordem, os arquivos .sql ainda não aplicados. Devolve os nomes aplicados agora. */
export async function migrar(db: Db, pasta = PASTA_MIGRACOES): Promise<string[]> {
  await db.executar(
    "create table if not exists _migracoes (nome text primary key, aplicada_em timestamptz not null default now())",
  );
  const feitas = new Set((await db.query<{ nome: string }>("select nome from _migracoes")).map((r) => r.nome));
  const arquivos = (await readdir(pasta)).filter((f) => f.endsWith(".sql")).sort();
  const aplicadas: string[] = [];
  for (const nome of arquivos) {
    if (feitas.has(nome)) continue;
    const sql = await readFile(path.join(pasta, nome), "utf8");
    await db.transacao(async (tx) => {
      await tx.executar(sql);
      await tx.query("insert into _migracoes (nome) values ($1)", [nome]);
    });
    aplicadas.push(nome);
  }
  return aplicadas;
}
