import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { moderar } from "@/app/acoes";
import { boletinsCompartilhados } from "@/lib/boletins/repositorio";
import { db } from "@/lib/db/conexao";
import { perfilAtual } from "@/lib/sessao";

export const metadata: Metadata = { title: "Administração", robots: { index: false } };

function Alternar({ id, campo, valor, rotulo }: { id: number; campo: string; valor: boolean; rotulo: string }) {
  return (
    <form action={moderar} style={{ display: "inline" }}>
      <input type="hidden" name="boletim_id" value={id} />
      <input type="hidden" name="campo" value={campo} />
      <input type="hidden" name="valor" value={valor ? "1" : "0"} />
      <button type="submit" className="secundario">
        {rotulo}
      </button>
    </form>
  );
}

export default async function Admin() {
  const perfil = await perfilAtual();
  if (!perfil?.admin) notFound();
  const banco = db();
  const [boletins, numeros, execucoes, envios] = await Promise.all([
    boletinsCompartilhados(banco),
    banco.query<{ perfis: number; confirmados: number; ativos: number; alertas: number }>(
      `select (select count(*)::int from perfis) as perfis,
              (select count(*)::int from perfis where confirmado_em is not null) as confirmados,
              (select count(*)::int from perfis where confirmado_em is not null and descadastrado_em is null) as ativos,
              (select count(*)::int from boletins where pessoal) as alertas`,
    ),
    banco.query<{ etapa: string; data: string | null; inicio: string; ok: boolean | null; detalhes: unknown }>(
      `select etapa, data::text as data, to_char(inicio at time zone 'America/Bahia', 'DD/MM HH24:MI') as inicio, ok, detalhes
       from execucoes order by id desc limit 20`,
    ),
    banco.query<{ data: string; status: string; n: number }>(
      `select data::text as data, status, count(*)::int as n from envios
       where data >= current_date - 7 group by data, status order by data desc, status`,
    ),
  ]);
  const n = numeros[0];
  return (
    <>
      <h1>Administração</h1>
      <p>
        {n.perfis} cadastros, {n.confirmados} confirmados, {n.ativos} recebendo, {n.alertas} alertas.
      </p>

      <h2>Boletins criados por usuários</h2>
      {boletins.length === 0 && <p className="suave">Nenhum ainda.</p>}
      <table className="tabela">
        <tbody>
          {boletins.map((b) => (
            <tr key={b.id}>
              <td>
                <Link href={`/boletins/${b.slug}`}>{b.titulo}</Link>
                <div className="pequeno suave">
                  {b.dono_email ?? "sem dono"} · {b.assinantes ?? 0} assinantes
                </div>
              </td>
              <td style={{ whiteSpace: "nowrap" }}>
                <Alternar id={b.id} campo="destaque" valor={!b.destaque} rotulo={b.destaque ? "Tirar do catálogo" : "Pôr no catálogo"} />{" "}
                <Alternar id={b.id} campo="oculto" valor={!b.oculto} rotulo={b.oculto ? "Reexibir" : "Ocultar"} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Envios dos últimos 7 dias</h2>
      <table className="tabela">
        <tbody>
          {envios.map((e) => (
            <tr key={`${e.data}-${e.status}`}>
              <td>{e.data}</td>
              <td>{e.status}</td>
              <td>{e.n}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Execuções recentes</h2>
      <table className="tabela">
        <tbody>
          {execucoes.map((e, i) => (
            <tr key={i}>
              <td>{e.inicio}</td>
              <td>{e.etapa}</td>
              <td>{e.ok === null ? "em andamento" : e.ok ? "ok" : "falhou"}</td>
              <td className="pequeno">
                <code>{JSON.stringify(e.detalhes).slice(0, 160)}</code>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
