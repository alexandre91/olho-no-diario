import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatarValor, tituloDeExibicao } from "@/lib/apresentacao";
import { nomeCategoria } from "@/lib/categorias";
import { obterPublicacao } from "@/lib/consultas";
import { dataPorExtenso } from "@/lib/datas";
import { db } from "@/lib/db/conexao";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await obterPublicacao(db(), Number((await params).id) || 0);
  return { title: p ? tituloDeExibicao(p.titulo, p.texto) : "Publicação", robots: { index: false, follow: false } };
}

export default async function Publicacao({ params }: Props) {
  const id = Number((await params).id);
  const p = Number.isInteger(id) ? await obterPublicacao(db(), id) : null;
  if (!p) notFound();
  return (
    <>
      <p className="pequeno suave">{p.caminho.join(" › ")}</p>
      <h1>{tituloDeExibicao(p.titulo, p.texto)}</h1>
      <p className="suave">
        DOE de {dataPorExtenso(p.data)} · <a href={p.url_doe}>ver no site do DOE</a> ·{" "}
        <Link href={`/api/v1/publicacoes/${p.id}`}>JSON</Link>
      </p>
      {p.resumo && (
        <div className="caixa">
          <p style={{ margin: 0 }}>
            <strong>Resumo (IA):</strong> {p.resumo}
          </p>
          <p className="pequeno suave" style={{ margin: "6px 0 0" }}>
            {p.categoria && nomeCategoria(p.categoria)}
            {p.escalao ? ` · ${p.escalao}º escalão` : ""}
            {p.envolve_sefaz ? " · envolve a SEFAZ" : ""}
            {p.valor_total ? ` · ${formatarValor(p.valor_total)}` : ""}
          </p>
        </div>
      )}
      <div className="texto-publicacao">{p.texto}</div>
      <p className="pequeno suave" style={{ marginTop: 12 }}>
        Texto extraído automaticamente do DOE; tabelas aparecem com colunas separadas por “|”. Em caso de dúvida, vale o original.
      </p>
    </>
  );
}
