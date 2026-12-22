import Link from "next/link";
import { FormAcesso } from "@/components/FormAcesso";
import { catalogo } from "@/lib/boletins/repositorio";
import { listarEdicoes } from "@/lib/consultas";
import { dataPorExtenso } from "@/lib/datas";
import { db } from "@/lib/db/conexao";

export default async function Inicio({ searchParams }: { searchParams: Promise<{ conta?: string }> }) {
  const { conta } = await searchParams;
  const [boletins, ultimas] = await Promise.all([catalogo(db()), listarEdicoes(db(), { limite: 1 })]);
  const ultima = ultimas[0];
  return (
    <>
      {conta === "apagada" && <p className="sucesso">Sua conta e seus dados foram apagados.</p>}
      <h1>O Diário Oficial da Bahia, resumido no seu e-mail</h1>
      <p>
        Todo dia útil, às 7h, um resumo do que saiu no Diário Oficial do Estado da Bahia sobre o que você acompanha:
        boletins prontos, como o da Secretaria da Fazenda, e alertas próprios com seu nome, sua unidade ou o tema que quiser.
      </p>
      {ultima && (
        <p className="suave pequeno">
          Última edição lida: nº {ultima.numero}, {dataPorExtenso(ultima.data)}, com {ultima.total_publicacoes} publicações.
        </p>
      )}

      <div className="caixa">
        <h2 style={{ marginTop: 0 }}>Inscreva-se</h2>
        <FormAcesso
          botao="Inscrever"
          boletins={boletins
            .filter((b) => b.dono_id === null)
            .map((b) => ({ slug: b.slug, titulo: b.titulo, marcado: b.slug === "sefaz" }))}
        />
      </div>

      <h2>Boletins prontos</h2>
      <div className="cartoes">
        {boletins.map((b) => (
          <div key={b.id} className="cartao">
            <h3>
              <Link href={`/boletins/${b.slug}`}>{b.titulo}</Link>
            </h3>
            <p className="pequeno">{b.descricao}</p>
          </div>
        ))}
      </div>

      <h2>Alertas do seu jeito</h2>
      <p>
        Descreva em palavras o que quer acompanhar (“meu nome”, “tudo da GEINI”, “nomeações na Secretaria da Saúde”,
        “contratos de TI da SEFAZ”). A IA monta o filtro, você ajusta e vê a prévia do que teria chegado nos últimos 30 dias
        antes de salvar. <Link href="/alertas/novo">Criar alerta</Link>.
      </p>

      <h2>Dados abertos</h2>
      <p>
        Todas as publicações coletadas ficam disponíveis em <Link href="/busca">busca</Link>, numa{" "}
        <Link href="/dados">API aberta</Link> e num arquivo completo para download.
      </p>
    </>
  );
}
