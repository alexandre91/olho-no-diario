import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import type { EdicaoColetada } from "./doe/tipos";

/** Caminho relativo do arquivo de uma edição: AAAA/MM/AAAA-MM-DD_<id>.json.gz */
export function caminhoRelativo(data: string, idEdicao: number): string {
  const [a, m] = data.split("-");
  return path.posix.join(a, m, `${data}_${idEdicao}.json.gz`);
}

export async function salvarEdicao(base: string, ec: EdicaoColetada): Promise<string> {
  const destino = path.join(base, caminhoRelativo(ec.edicao.data, ec.edicao.id));
  await mkdir(path.dirname(destino), { recursive: true });
  await writeFile(destino, gzipSync(Buffer.from(JSON.stringify(ec), "utf8"), { level: 9 }));
  return destino;
}

export async function lerEdicao(arquivo: string): Promise<EdicaoColetada> {
  return JSON.parse(gunzipSync(await readFile(arquivo)).toString("utf8")) as EdicaoColetada;
}

/** Lista os arquivos de edição sob a base, em ordem cronológica. */
export async function listarArquivo(base: string): Promise<string[]> {
  const saida: string[] = [];
  const visitar = async (dir: string) => {
    let entradas;
    try {
      entradas = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entradas) {
      if (e.name.startsWith(".")) continue; // .git do ramo de dados
      const p = path.join(dir, e.name);
      if (e.isDirectory()) await visitar(p);
      else if (e.name.endsWith(".json.gz")) saida.push(p);
    }
  };
  await visitar(base);
  return saida.sort((a, b) => path.basename(a).localeCompare(path.basename(b)));
}

/** IDs de edição já presentes no arquivo. */
export async function edicoesNoArquivo(base: string): Promise<Set<number>> {
  const ids = new Set<number>();
  for (const f of await listarArquivo(base)) {
    const m = path.basename(f).match(/_(\d+)\.json\.gz$/);
    if (m) ids.add(Number(m[1]));
  }
  return ids;
}
