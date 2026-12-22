import { edicoesNoArquivo, salvarEdicao } from "./arquivo";
import { comporBoletim, type Redator } from "./boletins/compor";
import { garantirBoletinsProntos, gravarEdicaoBoletim, type Boletim } from "./boletins/repositorio";
import type { ConteudoBoletim } from "./boletins/tipos";
import { config } from "./config";
import { somarDias } from "./datas";
import type { Db } from "./db/conexao";
import { importarEdicao } from "./db/importar";
import { coletarEdicao, edicoesDaData } from "./doe/cliente";
import { enviarEmail } from "./email/enviar";
import { emailDiario } from "./email/modelos";
import type { Perfil } from "./perfis";

type Log = (m: string) => void;

/** Coleta as edições das datas indicadas que ainda não estão no banco, grava no arquivo e importa. */
export async function coletarNovas(
  db: Db,
  datas: string[],
  opcoes: { arquivo?: string; log?: Log } = {},
): Promise<number[]> {
  const log = opcoes.log ?? console.log;
  const noBanco = new Set(
    (await db.query<{ id: number }>("select id from edicoes where data = any($1::date[])", [datas])).map((r) => r.id),
  );
  const noArquivo = opcoes.arquivo ? await edicoesNoArquivo(opcoes.arquivo) : new Set<number>();
  const novas: number[] = [];
  for (const data of datas) {
    for (const edicao of await edicoesDaData(data)) {
      if (noBanco.has(edicao.id)) continue;
      const t0 = Date.now();
      const ec = await coletarEdicao(edicao);
      if (opcoes.arquivo && !noArquivo.has(edicao.id)) await salvarEdicao(opcoes.arquivo, ec);
      await importarEdicao(db, ec);
      novas.push(edicao.id);
      log(
        `Coletada edição ${edicao.id} (nº ${edicao.numero}${edicao.suplemento ? ", suplemento" : ""}, ${data}): ` +
          `${ec.publicacoes.length} publicações, ${ec.falhas.length} falhas, ${Math.round((Date.now() - t0) / 1000)}s`,
      );
    }
  }
  return novas;
}

/** Edições ainda não incluídas em nenhum boletim (ignora as de mais de uma semana, como as da carga histórica). */
export async function edicoesPendentes(db: Db, data: string): Promise<number[]> {
  const r = await db.query<{ id: number }>(
    `select id from edicoes where boletim_data is null and data <= $1::date and data >= $1::date - 7 order by data, id`,
    [data],
  );
  return r.map((x) => x.id);
}

/**
 * Edições que entram no boletim do dia: as que ele já usa mais as pendentes, para que um suplemento
 * publicado depois se some ao boletim em vez de substituí-lo. Sem pendentes, só recompõe a pedido.
 */
export async function edicoesDoBoletim(db: Db, data: string, recompor = false): Promise<number[]> {
  const pendentes = await edicoesPendentes(db, data);
  if (!pendentes.length && !recompor) return [];
  const usadas = await db.query<{ id: number }>("select id from edicoes where boletim_data = $1::date", [data]);
  return [...new Set([...usadas.map((r) => r.id), ...pendentes])].sort((a, b) => a - b);
}

/** Compõe a edição do dia de cada boletim com assinantes (e dos prontos, que têm página pública). */
export async function comporDia(
  db: Db,
  data: string,
  edicoes: number[],
  opcoes: { redator?: Redator; log?: Log } = {},
): Promise<{ boletins: number }> {
  const log = opcoes.log ?? console.log;
  await garantirBoletinsProntos(db);
  const boletins = await db.query<Boletim>(
    `select b.id, b.slug, b.titulo, b.descricao, b.tipo, b.secoes, b.dono_id, b.pessoal, b.destaque, b.oculto
     from boletins b
     where not b.oculto and (b.dono_id is null or exists (
       select 1 from assinaturas a join perfis p on p.id = a.perfil_id
       where a.boletim_id = b.id and p.confirmado_em is not null and p.descadastrado_em is null))
     order by b.id`,
  );
  for (const b of boletins) {
    const conteudo = await comporBoletim(db, b, data, edicoes, {
      redator: b.tipo === "editorial" ? opcoes.redator : undefined,
      log,
    });
    await gravarEdicaoBoletim(db, b.id, conteudo);
    log(`Boletim ${b.slug}: ${conteudo.total_itens} itens (${conteudo.redacao}).`);
  }
  await db.query("update edicoes set boletim_data = $1 where id = any($2::int[])", [data, edicoes]);
  return { boletins: boletins.length };
}

/** Horário de entrega do dia (fuso da Bahia, UTC−3). */
export function horarioDeEntrega(data: string): Date {
  return new Date(`${data}T${String(config.horaEnvio).padStart(2, "0")}:00:00-03:00`);
}

/** Envia um e-mail por pessoa com os boletins e alertas que ela assina. Idempotente por pessoa e dia. */
export async function enviarDia(
  db: Db,
  data: string,
  opcoes: { apenasPara?: string[]; agora?: boolean; reenviar?: boolean; log?: Log } = {},
): Promise<{ enviados: number; vazios: number; falhas: number }> {
  const log = opcoes.log ?? console.log;
  const perfis = await db.query<Perfil>(
    `select p.id, p.email, p.nome, p.confirmado_em, p.descadastrado_em, p.token_descadastro, p.admin
     from perfis p
     where p.confirmado_em is not null and p.descadastrado_em is null
       and exists (select 1 from assinaturas a where a.perfil_id = p.id)
       and ($1::text[] is null or p.email = any($1::text[]))
     order by p.id`,
    [opcoes.apenasPara?.map((e) => e.toLowerCase()) ?? null],
  );
  const conteudos = await db.query<{ boletim_id: number; pessoal: boolean; conteudo: ConteudoBoletim }>(
    `select eb.boletim_id, b.pessoal, eb.conteudo from edicoes_boletim eb join boletins b on b.id = eb.boletim_id
     where eb.data = $1 and not b.oculto`,
    [data],
  );
  const porBoletim = new Map(conteudos.map((c) => [c.boletim_id, c]));
  let enviados = 0;
  let vazios = 0;
  let falhas = 0;

  for (const perfil of perfis) {
    if (!opcoes.reenviar) {
      const [ja] = await db.query("select 1 from envios where perfil_id = $1 and data = $2 and status <> 'falhou'", [
        perfil.id,
        data,
      ]);
      if (ja) continue;
    }
    const ids = (await db.query<{ boletim_id: number }>("select boletim_id from assinaturas where perfil_id = $1", [perfil.id]))
      .map((r) => r.boletim_id);
    const meus = ids.map((id) => porBoletim.get(id)).filter((c) => c !== undefined);
    const alertas = meus.filter((c) => c.pessoal && c.conteudo.total_itens > 0).map((c) => c.conteudo);
    const boletins = meus.filter((c) => !c.pessoal).map((c) => c.conteudo);
    const itens = [...alertas, ...boletins].reduce((n, c) => n + c.total_itens, 0);

    const registrar = (status: string, provedorId: string | null, erro: string | null) =>
      db.query(
        `insert into envios (perfil_id, data, status, provedor_id, erro, itens) values ($1, $2, $3, $4, $5, $6)
         on conflict (perfil_id, data) do update set status = excluded.status, provedor_id = excluded.provedor_id,
           erro = excluded.erro, itens = excluded.itens, criado_em = now()`,
        [perfil.id, data, status, provedorId, erro, itens],
      );

    if (itens === 0) {
      await registrar("vazio", null, null);
      vazios++;
      continue;
    }
    const email = emailDiario({ data, conteudos: boletins, alertas, tokenDescadastro: perfil.token_descadastro });
    try {
      const agendar = opcoes.agora ? undefined : horarioDeEntrega(data);
      const r = await enviarEmail({
        para: perfil.email,
        assunto: email.assunto,
        html: email.html,
        texto: email.texto,
        cabecalhos: email.cabecalhos,
        agendarPara: agendar,
        chaveIdempotencia: opcoes.reenviar ? undefined : `diario-${perfil.id}-${data}`,
        tags: [{ name: "tipo", value: "diario" }],
      });
      await registrar(agendar && agendar.getTime() > Date.now() + 60_000 ? "agendado" : "enviado", r.id, null);
      enviados++;
      log(`E-mail para perfil ${perfil.id}: ${itens} itens${r.local ? ` (gravado em ${r.local})` : ""}.`);
    } catch (e) {
      falhas++;
      await registrar("falhou", null, e instanceof Error ? e.message : String(e));
      // O log da rotina é público no GitHub Actions: mensagens do provedor podem citar endereços.
      const motivo = (e instanceof Error ? e.message : String(e)).replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[e-mail]");
      log(`Falha no envio para perfil ${perfil.id}: ${motivo}`);
    }
  }
  return { enviados, vazios, falhas };
}

export async function registrarExecucao<T>(
  db: Db,
  etapa: string,
  data: string | null,
  fn: () => Promise<T>,
): Promise<T> {
  const [{ id }] = await db.query<{ id: number }>("insert into execucoes (etapa, data) values ($1, $2) returning id", [
    etapa,
    data,
  ]);
  try {
    const r = await fn();
    await db.query("update execucoes set fim = now(), ok = true, detalhes = $2::text::jsonb where id = $1", [
      id,
      JSON.stringify(r ?? {}),
    ]);
    return r;
  } catch (e) {
    await db.query("update execucoes set fim = now(), ok = false, detalhes = $2::text::jsonb where id = $1", [
      id,
      JSON.stringify({ erro: e instanceof Error ? e.message : String(e) }),
    ]);
    throw e;
  }
}

export const datasDeColeta = (hoje: string) => [somarDias(hoje, -1), hoje];
