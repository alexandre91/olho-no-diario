/**
 * Rotina diária: coleta → triagem (Haiku) → composição (Opus no Boletim SEFAZ) → envio agendado para as 7h.
 *
 *   npm run diario
 *   npm run diario -- --data 2026-12-22 --apenas-para eu@exemplo.com --agora
 *   npm run diario -- --sem-envio
 *
 * Variáveis: DATABASE_URL, ANTHROPIC_API_KEY, RESEND_API_KEY, SITE_URL, ARQUIVO_DIR, RETENCAO_DIAS.
 * Sem ANTHROPIC_API_KEY a triagem é pulada (só regras) e o boletim sai com os títulos; sem RESEND_API_KEY os e-mails
 * vão para .dados-local/emails.
 */
import { parseArgs } from "node:util";
import { config } from "@/lib/config";
import { hojeNaBahia, validarData } from "@/lib/datas";
import { conectar } from "@/lib/db/conexao";
import { aplicarRetencao } from "@/lib/db/importar";
import { migrar } from "@/lib/db/migrar";
import { redatorClaude } from "@/lib/ia/editorial";
import { iaConfigurada, type Uso } from "@/lib/ia/modelos";
import { triarEdicoes } from "@/lib/ia/triagem";
import { coletarNovas, comporDia, datasDeColeta, edicoesPendentes, enviarDia, registrarExecucao } from "@/lib/pipeline";

const { values } = parseArgs({
  options: {
    data: { type: "string" },
    "sem-coleta": { type: "boolean", default: false },
    "sem-envio": { type: "boolean", default: false },
    "apenas-para": { type: "string", multiple: true },
    agora: { type: "boolean", default: false },
    reenviar: { type: "boolean", default: false },
    recompor: { type: "boolean", default: false },
  },
});

const data = validarData(values.data ?? hojeNaBahia());
const db = conectar(undefined, { max: 2 });
const log = (m: string) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${m}`);

try {
  await migrar(db);

  if (!values["sem-coleta"]) {
    await registrarExecucao(db, "coleta", data, async () => ({
      novas: await coletarNovas(db, datasDeColeta(data), { arquivo: process.env.ARQUIVO_DIR ?? "arquivo", log }),
    }));
  }

  let edicoes = await edicoesPendentes(db, data);
  if (!edicoes.length && values.recompor) {
    edicoes = (await db.query<{ id: number }>("select id from edicoes where boletim_data = $1", [data])).map((r) => r.id);
  }
  if (!edicoes.length) {
    log("Nenhuma edição nova desde a última execução; o envio usa o boletim já montado.");
  } else {
    log(`Edições do boletim de ${data}: ${edicoes.join(", ")}`);
    const uso: Uso = { entrada: 0, saida: 0, cache: 0 };
    if (iaConfigurada()) {
      await registrarExecucao(db, "triagem", data, async () => {
        const r = await triarEdicoes(db, edicoes, { log, concorrencia: 4 });
        log(`Triagem: ${r.triadas} pela IA, ${r.porRegra} por regra fixa, ${r.reserva} por regra de reserva, ${r.falhas.length} falhas.`);
        return { ...r, falhas: r.falhas.length };
      });
    } else {
      log("ANTHROPIC_API_KEY ausente: triagem por regras de reserva, sem resumos de IA.");
      await registrarExecucao(db, "triagem", data, async () => {
        const r = await triarEdicoes(db, edicoes, { somenteRegras: true, log });
        return { ...r, falhas: r.falhas.length };
      });
    }
    await registrarExecucao(db, "composicao", data, () =>
      comporDia(db, data, edicoes, { redator: iaConfigurada() ? redatorClaude(uso) : undefined, log }),
    );
    log(`Tokens (composição): ${uso.entrada} entrada, ${uso.saida} saída.`);
  }

  if (!values["sem-envio"]) {
    const r = await registrarExecucao(db, "envio", data, () =>
      enviarDia(db, data, {
        apenasPara: values["apenas-para"],
        agora: values.agora,
        reenviar: values.reenviar,
        log,
      }),
    );
    log(`Envio: ${r.enviados} enviados, ${r.vazios} sem conteúdo, ${r.falhas} falhas.`);
    if (r.falhas) process.exitCode = 1;
  }

  const apagadas = await aplicarRetencao(db, config.retencaoDias);
  if (apagadas) log(`Retenção: ${apagadas} edições com mais de ${config.retencaoDias} dias saíram do banco.`);
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await db.fechar();
}
