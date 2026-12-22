import type { Metadata } from "next";

export const metadata: Metadata = { title: "Sobre e privacidade" };

export default function Sobre() {
  return (
    <>
      <h1>Sobre</h1>
      <p>
        O Olho no Diário é um projeto pessoal, de código aberto e <strong>não oficial</strong>. Não tem vínculo com a Secretaria
        da Fazenda, com o Governo da Bahia nem com a EGBA, responsável pelo Diário Oficial do Estado (DOE).
      </p>
      <p>
        Todo dia, o sistema lê a edição do DOE na versão pública de acesso sem cadastro, classifica cada publicação com apoio de
        inteligência artificial (modelos Claude, da Anthropic) e monta os boletins. Resumos e classificações automáticos podem
        errar: o texto com validade jurídica é sempre o publicado no DOE, e cada item tem o link para o original.
      </p>

      <h2>Privacidade</h2>
      <ul>
        <li>Guardamos seu e-mail, os boletins e alertas que você assina ou cria e o registro de envios.</li>
        <li>Seu e-mail é usado só para mandar os boletins e os links de acesso. Não é vendido nem compartilhado.</li>
        <li>O envio usa o serviço Resend; o banco de dados fica no Supabase; o site, na Vercel.</li>
        <li>Os pedidos de alerta em texto livre são enviados à API da Anthropic para virar filtro.</li>
        <li>Endereços IP são usados, em forma de hash, só para limitar abusos.</li>
        <li>
          Você pode sair de todos os e-mails com um clique e apagar sua conta no painel, o que remove seus dados do banco.
        </li>
        <li>
          As publicações do DOE são públicas. Mesmo assim, as páginas de publicações deste site pedem aos buscadores que não as
          indexem.
        </li>
      </ul>

      <h2>Contato</h2>
      <p>
        Sugestões e correções: responda a qualquer e-mail do boletim ou abra uma issue no repositório do projeto.
      </p>
    </>
  );
}
