import { readFileSync } from "node:fs";
import path from "node:path";
import type { Db } from "@/lib/db/conexao";
import { migrar } from "@/lib/db/migrar";
import { bancoPglite } from "@/lib/db/pglite";
import { parseIndice } from "@/lib/doe/indice";
import { hashTexto, htmlParaTexto } from "@/lib/doe/publicacao";
import type { EdicaoColetada } from "@/lib/doe/tipos";

export const fixture = (nome: string) => readFileSync(path.join(__dirname, "fixtures", nome), "utf8");

export async function bancoDeTeste(): Promise<Db> {
  const db = await bancoPglite();
  await migrar(db);
  return db;
}

/**
 * Edição de 22/12/2026 montada a partir das amostras: índice completo; as três matérias baixadas têm texto real
 * e as demais recebem o título como texto.
 */
export function edicaoDeTeste(): EdicaoColetada {
  const textos = new Map<number, string>();
  for (const id of [1377672, 1377910, 1377866]) textos.set(id, htmlParaTexto(fixture(`materia-${id}.html`)));
  const indice = parseIndice(fixture("indice-23035.html"));
  return {
    fonte: "doe-ba",
    versao: 1,
    edicao: { id: 23035, data: "2026-12-22", numero: 24544, suplemento: false, tipo: "DOE", paginas: 88 },
    coletadaEm: "2026-12-22T09:00:00.000Z",
    publicacoes: indice.map((m) => {
      const texto = textos.get(m.id) ?? m.titulo;
      return { ...m, edicaoId: 23035, data: "2026-12-22", texto, hash: hashTexto(texto) };
    }),
    falhas: [],
  };
}
