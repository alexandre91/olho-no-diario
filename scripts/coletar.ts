/**
 * Coleta edições do DOE-BA e grava no arquivo (json.gz por edição) e, se houver DATABASE_URL, no banco.
 *
 *   npm run coletar                       # edições de hoje (fuso da Bahia)
 *   npm run coletar -- --data 2026-12-19
 *   npm run coletar -- --de 2026-01-01 --ate 2026-01-31   # carga histórica
 *   npm run coletar -- --sem-banco --forcar
 *
 * Variáveis: ARQUIVO_DIR (padrão ./arquivo), DATABASE_URL, DOE_INTERVALO_MS.
 */
import { parseArgs } from "node:util";
import { edicoesNoArquivo, salvarEdicao } from "@/lib/arquivo";
import { hojeNaBahia, intervaloDeDatas, validarData } from "@/lib/datas";
import { coletarEdicao, edicoesDaData } from "@/lib/doe/cliente";
import type { EdicaoColetada } from "@/lib/doe/tipos";

const { values } = parseArgs({
  options: {
    data: { type: "string" },
    de: { type: "string" },
    ate: { type: "string" },
    "sem-banco": { type: "boolean", default: false },
    forcar: { type: "boolean", default: false },
    concorrencia: { type: "string", default: "2" },
  },
});

const base = process.env.ARQUIVO_DIR ?? "arquivo";
const hoje = hojeNaBahia();
const inicio = validarData(values.de ?? values.data ?? hoje);
const fim = validarData(values.ate ?? values.data ?? (values.de ? hoje : inicio));
const usarBanco = !values["sem-banco"] && Boolean(process.env.DATABASE_URL);

type Importador = (ec: EdicaoColetada) => Promise<unknown>;
async function obterImportador(): Promise<{ importar: Importador; fechar: () => Promise<void> } | null> {
  if (!usarBanco) return null;
  const { conectar } = await import("@/lib/db/conexao");
  const { importarEdicao } = await import("@/lib/db/importar");
  const db = conectar(undefined, { max: 1 });
  return { importar: (ec) => importarEdicao(db, ec), fechar: () => db.fechar() };
}

async function main() {
  const jaArquivadas = await edicoesNoArquivo(base);
  const banco = await obterImportador();
  let totalEdicoes = 0;
  let totalFalhas = 0;
  try {
    for (const data of intervaloDeDatas(inicio, fim)) {
      const edicoes = await edicoesDaData(data);
      if (!edicoes.length) {
        console.log(`${data}: sem edição`);
        continue;
      }
      for (const edicao of edicoes) {
        if (jaArquivadas.has(edicao.id) && !values.forcar) {
          console.log(`${data}: edição ${edicao.id} já arquivada, pulando (use --forcar para recoletar)`);
          continue;
        }
        const t0 = Date.now();
        let ultimo = 0;
        const ec = await coletarEdicao(edicao, {
          concorrencia: Number(values.concorrencia),
          aoProgredir: (feitas, total) => {
            if (feitas - ultimo >= 100 || feitas === total) {
              ultimo = feitas;
              console.log(`  ${data} #${edicao.id}: ${feitas}/${total}`);
            }
          },
        });
        const destino = await salvarEdicao(base, ec);
        if (banco) await banco.importar(ec);
        totalEdicoes++;
        totalFalhas += ec.falhas.length;
        const seg = ((Date.now() - t0) / 1000).toFixed(0);
        console.log(
          `${data}: edição ${edicao.id} nº ${edicao.numero}${edicao.suplemento ? " (suplemento)" : ""}: ` +
            `${ec.publicacoes.length} publicações, ${ec.falhas.length} falhas, ${seg}s → ${destino}` +
            (banco ? " + banco" : ""),
        );
        for (const f of ec.falhas.slice(0, 5)) console.log(`    falha ${f.id}: ${f.erro}`);
      }
    }
  } finally {
    await banco?.fechar();
  }
  console.log(`Concluído: ${totalEdicoes} edições coletadas, ${totalFalhas} falhas.`);
  // Falhas parciais não derrubam o job; a próxima execução com --forcar recoleta a edição.
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
