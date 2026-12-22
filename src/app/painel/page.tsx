import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { alternarAssinatura, apagarMinhaConta, sair } from "@/app/acoes";
import { assinaturasDoPerfil, boletinsDoDono, catalogo } from "@/lib/boletins/repositorio";
import { db } from "@/lib/db/conexao";
import { descreverFiltro } from "@/lib/filtro";
import { perfilAtual } from "@/lib/sessao";

export const metadata: Metadata = { title: "Meu painel", robots: { index: false } };

export default async function Painel({
  searchParams,
}: {
  searchParams: Promise<{ bemvindo?: string; salvo?: string; conta?: string }>;
}) {
  const perfil = await perfilAtual();
  if (!perfil) redirect("/entrar?destino=/painel");
  const aviso = await searchParams;
  const [prontos, assinados, meus] = await Promise.all([
    catalogo(db()),
    assinaturasDoPerfil(db(), perfil.id),
    boletinsDoDono(db(), perfil.id),
  ]);
  const assinadosIds = new Set(assinados.map((b) => b.id));
  const alertas = meus.filter((b) => b.pessoal);
  const compartilhados = meus.filter((b) => !b.pessoal);
  const outrosAssinados = assinados.filter((b) => !b.pessoal && b.dono_id !== perfil.id && !prontos.some((p) => p.id === b.id));

  return (
    <>
      <h1>Meu painel</h1>
      <p className="suave">
        {perfil.email}
        {perfil.descadastrado_em ? " · descadastrado: nenhum e-mail será enviado até você entrar de novo" : ""}
      </p>
      {aviso.bemvindo && (
        <p className="sucesso">E-mail confirmado. O próximo boletim chega às 7h do próximo dia com edição do DOE.</p>
      )}
      {aviso.salvo && <p className="sucesso">Alerta salvo.</p>}

      <h2>Boletins</h2>
      <table className="tabela">
        <tbody>
          {[...prontos, ...outrosAssinados].map((b) => {
            const assinado = assinadosIds.has(b.id);
            return (
              <tr key={b.id}>
                <td>
                  <Link href={`/boletins/${b.slug}`}>{b.titulo}</Link>
                  <div className="pequeno suave">{b.descricao}</div>
                </td>
                <td style={{ width: 150 }}>
                  <form action={alternarAssinatura}>
                    <input type="hidden" name="boletim_id" value={b.id} />
                    <input type="hidden" name="acao" value={assinado ? "cancelar" : "assinar"} />
                    <button type="submit" className={assinado ? "secundario" : ""}>
                      {assinado ? "Cancelar" : "Assinar"}
                    </button>
                  </form>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <h2>Meus alertas</h2>
      {alertas.length === 0 && <p className="suave">Nenhum alerta ainda.</p>}
      {alertas.map((a) => (
        <div key={a.id} className="item">
          <Link className="titulo" href={`/alertas/${a.id}`}>
            {a.titulo}
          </Link>
          <div className="meta">{a.secoes.map((s) => descreverFiltro(s.filtro)).join(" | ")}</div>
          {!assinadosIds.has(a.id) && <div className="pequeno suave">Pausado: não entra no e-mail.</div>}
        </div>
      ))}
      <p>
        <Link className="botao" href="/alertas/novo">
          Criar alerta
        </Link>
      </p>

      <h2>Boletins que criei</h2>
      {compartilhados.length === 0 && (
        <p className="suave">
          Monte um boletim com várias seções e compartilhe o link com sua equipe. <Link href="/boletins/novo">Criar boletim</Link>.
        </p>
      )}
      {compartilhados.map((b) => (
        <div key={b.id} className="item">
          <Link className="titulo" href={`/boletins/${b.slug}`}>
            {b.titulo}
          </Link>{" "}
          <span className="etiqueta">{b.assinantes ?? 0} assinantes</span>{" "}
          {b.destaque && <span className="etiqueta">no catálogo</span>} {b.oculto && <span className="etiqueta">oculto</span>}
        </div>
      ))}

      {perfil.admin && (
        <p>
          <Link href="/admin">Administração</Link>
        </p>
      )}

      <h2>Conta</h2>
      <form action={sair}>
        <button type="submit" className="secundario">
          Sair
        </button>
      </form>
      <details style={{ marginTop: 20 }}>
        <summary>Apagar minha conta</summary>
        <form action={apagarMinhaConta} style={{ marginTop: 10 }}>
          {aviso.conta === "confirme" && <p className="erro">Digite APAGAR para confirmar.</p>}
          <p>Apaga seu e-mail, assinaturas, alertas e histórico de envios. Boletins que você compartilhou ficam sem dono.</p>
          <label htmlFor="confirmacao">Digite APAGAR para confirmar</label>
          <div className="linha">
            <input id="confirmacao" name="confirmacao" type="text" autoComplete="off" />
            <button type="submit" className="perigo">
              Apagar conta
            </button>
          </div>
        </form>
      </details>
    </>
  );
}
