import { CATEGORIAS, GRUPOS } from "./categorias";
import { listarOrgaos } from "./consultas";
import type { Db } from "./db/conexao";
import { iaConfigurada } from "./ia/modelos";

/** Dados de apoio do editor de alertas e boletins. */
export async function dadosDoEditor(db: Db) {
  const orgaos = (await listarOrgaos(db, 180)).map((o) => o.orgao);
  const categorias: [string, string][] = [
    ...Object.entries(GRUPOS).map(([k, v]): [string, string] => [k, `${v} (todos)`]),
    ...Object.entries(CATEGORIAS),
  ];
  return { orgaos, categorias, iaDisponivel: iaConfigurada() };
}
