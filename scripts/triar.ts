/**
 * Tria (classifica com o Haiku) as publicações ainda sem classificação de um intervalo de datas.
 * Útil na entrada em produção, para a prévia de alertas cobrir os últimos 30 dias.
 *
 *   npm run triar -- --de 2026-11-22 --ate 2026-12-22
 */
import { parseArgs } from "node:util";
import { hojeNaBahia, validarData } from "@/lib/datas";
import { conectar } from "@/lib/db/conexao";
import { iaConfigurada, type Uso } from "@/lib/ia/modelos";
import { triarEdicoes } from "@/lib/ia/triagem";

const { values } = parseArgs({ options: { de: { type: "string" }, ate: { type: "string" } } });
const ate = validarData(values.ate ?? hojeNaBahia());
const de = validarData(values.de ?? ate);
if (!iaConfigurada()) {
  console.error("Defina ANTHROPIC_API_KEY.");
  process.exit(1);
}
const db = conectar(undefined, { max: 2 });
try {
  const edicoes = await db.query<{ id: number; data: string }>(
    "select id, data::text as data from edicoes where data between $1 and $2 order by data, id",
    [de, ate],
  );
  const total: Uso = { entrada: 0, saida: 0, cache: 0 };
  for (const e of edicoes) {
    const r = await triarEdicoes(db, [e.id], { log: console.log });
    total.entrada += r.uso.entrada;
    total.saida += r.uso.saida;
    console.log(`${e.data} #${e.id}: ${r.triadas} triadas, ${r.porRegra} por regra, ${r.reserva} reserva, ${r.falhas.length} falhas`);
  }
  console.log(`Tokens: ${total.entrada} entrada, ${total.saida} saída.`);
} finally {
  await db.fechar();
}
