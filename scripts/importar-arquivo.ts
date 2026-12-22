/**
 * Importa para o banco as edições do arquivo (json.gz) a partir de uma data.
 *
 *   npm run importar -- --de 2026-01-01 [--ate 2026-12-31]
 *
 * Variáveis: ARQUIVO_DIR (padrão ./arquivo), DATABASE_URL.
 */
import path from "node:path";
import { parseArgs } from "node:util";
import { lerEdicao, listarArquivo } from "@/lib/arquivo";
import { conectar } from "@/lib/db/conexao";
import { importarEdicao } from "@/lib/db/importar";

const { values } = parseArgs({ options: { de: { type: "string", default: "0000-00-00" }, ate: { type: "string" } } });
const base = process.env.ARQUIVO_DIR ?? "arquivo";
const db = conectar(undefined, { max: 1 });

try {
  const arquivos = (await listarArquivo(base)).filter((f) => {
    const data = path.basename(f).slice(0, 10);
    return data >= values.de! && (!values.ate || data <= values.ate);
  });
  let n = 0;
  for (const f of arquivos) {
    const ec = await lerEdicao(f);
    const r = await importarEdicao(db, ec);
    n++;
    console.log(`${path.basename(f)}: ${r.publicacoes} publicações (${r.alteradas} alteradas) [${n}/${arquivos.length}]`);
  }
  // Edições antigas importadas não devem cair num boletim.
  await db.query("update edicoes set boletim_data = data where boletim_data is null and data < current_date - 3");
  console.log(`Importadas ${n} edições.`);
} finally {
  await db.fechar();
}
