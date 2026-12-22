import { PGlite } from "@electric-sql/pglite";
import type { Db } from "./conexao";

/** Banco em memória (ou em pasta) para testes e desenvolvimento sem Postgres. */
export async function bancoPglite(pasta?: string): Promise<Db> {
  const pg = await PGlite.create(pasta);
  const embrulhar = (alvo: Pick<PGlite, "query" | "exec">, raiz: PGlite | null): Db => ({
    async query<T>(texto: string, params: unknown[] = []) {
      return (await alvo.query<T>(texto, params)).rows;
    },
    async executar(texto: string) {
      await alvo.exec(texto);
    },
    async transacao<R>(fn: (tx: Db) => Promise<R>) {
      if (!raiz) return fn(this as Db);
      return raiz.transaction((tx) => fn(embrulhar(tx, null)));
    },
    async fechar() {
      if (raiz) await raiz.close();
    },
  });
  return embrulhar(pg, pg);
}
