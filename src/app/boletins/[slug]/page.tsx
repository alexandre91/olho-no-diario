import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { alternarAssinatura } from "@/app/acoes";
import { FormAcesso } from "@/components/FormAcesso";
import { VisaoConteudo } from "@/components/ConteudoBoletim";
import { assinaturasDoPerfil, boletimPorSlug, datasDoBoletim, edicaoDoBoletim } from "@/lib/boletins/repositorio";
import { dataPorExtenso } from "@/lib/datas";
import { db } from "@/lib/db/conexao";
import { descreverFiltro } from "@/lib/filtro";
import { perfilAtual } from "@/lib/sessao";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ salvo?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const b = await boletimPorSlug(db(), (await params).slug);
  if (!b) return {};
  return { title: b.titulo, description: b.descricao, robots: b.dono_id && !b.destaque ? { index: false } : undefined };
}

export default async function PaginaBoletim({ params, searchParams }: Props) {
  const { slug } = await params;
  const { salvo } = await searchParams;
  const b = await boletimPorSlug(db(), slug);
  if (!b || b.pessoal || b.oculto) notFound();
  const perfil = await perfilAtual();
  const [datas, assinados] = await Promise.all([
    datasDoBoletim(db(), b.id),
    perfil ? assinaturasDoPerfil(db(), perfil.id) : Promise.resolve([]),
  ]);
  const assinado = assinados.some((x) => x.id === b.id);
  const ultima = datas[0] ? await edicaoDoBoletim(db(), b.id, datas[0].data) : null;

  return (
    <>
      {salvo && <p className="sucesso">Boletim salvo. Compartilhe este endereço com quem quiser.</p>}
      <h1>{b.titulo}</h1>
      <p>{b.descricao}</p>
      {perfil ? (
        <form action={alternarAssinatura}>
          <input type="hidden" name="boletim_id" value={b.id} />
          <input type="hidden" name="acao" value={assinado ? "cancelar" : "assinar"} />
          <button type="submit" className={assinado ? "secundario" : ""}>
            {assinado ? "Cancelar assinatura" : "Assinar este boletim"}
          </button>{" "}
          {b.dono_id === perfil.id && <Link href={`/boletins/${b.slug}/editar`}>Editar</Link>}
        </form>
      ) : (
        <div className="caixa">
          <p style={{ marginTop: 0 }}>
            <strong>Receba por e-mail</strong>
          </p>
          <FormAcesso botao="Assinar" boletins={[{ slug: b.slug, titulo: b.titulo, marcado: true }]} />
        </div>
      )}

      <details style={{ margin: "20px 0" }}>
        <summary>Como as seções são montadas</summary>
        <ul>
          {b.secoes.map((s) => (
            <li key={s.id}>
              <strong>{s.titulo}</strong>: {descreverFiltro(s.filtro)}.
            </li>
          ))}
        </ul>
      </details>

      {ultima ? (
        <>
          <h2>Edição de {dataPorExtenso(ultima.data)}</h2>
          <VisaoConteudo c={ultima} />
        </>
      ) : (
        <p className="suave">Ainda não há edições deste boletim. A primeira sai no próximo dia com DOE.</p>
      )}

      {datas.length > 1 && (
        <>
          <h2>Edições anteriores</h2>
          <ul>
            {datas.slice(1).map((d) => (
              <li key={d.data}>
                <Link href={`/boletins/${b.slug}/${d.data}`}>{dataPorExtenso(d.data)}</Link>{" "}
                <span className="suave">({d.total_itens} itens)</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
