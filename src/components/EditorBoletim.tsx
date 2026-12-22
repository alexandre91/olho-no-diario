"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { interpretar, previa, salvar } from "@/app/acoes";
import type { PublicacaoResumo } from "@/lib/consultas";
import type { Filtro } from "@/lib/filtro";

type FiltroForm = {
  cadernos: string[];
  orgaos: string[];
  categorias: string[];
  caminho_contem: string;
  escalao_max: "" | "1" | "2";
  envolve_sefaz: "" | "sim" | "nao";
  termos_todos: string;
  termos_algum: string;
  termos_nenhum: string;
};

type SecaoEd = {
  chave: string;
  titulo: string;
  pedido: string;
  explicacao: string;
  modo: "lista" | "pessoal";
  filtro: FiltroForm;
  previa?: { total: number; itens: PublicacaoResumo[]; de: string } | null;
  erro?: string;
};

export type SecaoInicial = { id: string; titulo: string; modo: string; filtro: Filtro };

const CADERNOS = ["EXECUTIVO", "LICITAÇÕES", "MUNICÍPIOS", "DIVERSOS"];
const linhas = (s: string) =>
  s
    .split(/\n|;/)
    .map((x) => x.trim())
    .filter(Boolean);

function paraForm(f?: Filtro): FiltroForm {
  return {
    cadernos: f?.cadernos ?? [],
    orgaos: f?.orgaos ?? [],
    categorias: f?.categorias ?? [],
    caminho_contem: (f?.caminho_contem ?? []).join("\n"),
    escalao_max: f?.escalao_max ? (String(f.escalao_max) as "1" | "2") : "",
    envolve_sefaz: f?.envolve_sefaz === true ? "sim" : f?.envolve_sefaz === false ? "nao" : "",
    termos_todos: (f?.termos_todos ?? []).join("\n"),
    termos_algum: (f?.termos_algum ?? []).join("\n"),
    termos_nenhum: (f?.termos_nenhum ?? []).join("\n"),
  };
}

function paraFiltro(f: FiltroForm): Filtro {
  return {
    cadernos: f.cadernos,
    orgaos: f.orgaos,
    categorias: f.categorias,
    caminho_contem: linhas(f.caminho_contem),
    escalao_max: f.escalao_max ? (Number(f.escalao_max) as 1 | 2) : null,
    envolve_sefaz: f.envolve_sefaz === "sim" ? true : f.envolve_sefaz === "nao" ? false : null,
    termos_todos: linhas(f.termos_todos),
    termos_algum: linhas(f.termos_algum),
    termos_nenhum: linhas(f.termos_nenhum),
  };
}

let contador = 0;
const novaSecao = (s?: SecaoInicial): SecaoEd => ({
  chave: `s${++contador}`,
  titulo: s?.titulo ?? "",
  pedido: "",
  explicacao: "",
  modo: s?.modo === "pessoal" ? "pessoal" : "lista",
  filtro: paraForm(s?.filtro),
});

function multiplos(e: React.ChangeEvent<HTMLSelectElement>): string[] {
  return Array.from(e.target.selectedOptions).map((o) => o.value);
}

export function EditorBoletim(props: {
  tipo: "alerta" | "boletim";
  orgaos: string[];
  categorias: [string, string][];
  iaDisponivel: boolean;
  inicial?: { id: number; titulo: string; descricao: string; secoes: SecaoInicial[] };
}) {
  const router = useRouter();
  const alerta = props.tipo === "alerta";
  const [titulo, setTitulo] = useState(props.inicial?.titulo ?? "");
  const [descricao, setDescricao] = useState(props.inicial?.descricao ?? "");
  const [secoes, setSecoes] = useState<SecaoEd[]>(() =>
    props.inicial?.secoes.length ? props.inicial.secoes.map(novaSecao) : [novaSecao()],
  );
  const [erro, setErro] = useState("");
  const [pendente, iniciar] = useTransition();
  const [ocupada, setOcupada] = useState<string | null>(null);

  const alterar = (chave: string, mudar: (s: SecaoEd) => SecaoEd) =>
    setSecoes((xs) => xs.map((s) => (s.chave === chave ? mudar(s) : s)));
  const alterarFiltro = (chave: string, campo: keyof FiltroForm, valor: unknown) =>
    alterar(chave, (s) => ({ ...s, filtro: { ...s.filtro, [campo]: valor }, previa: null }));

  const fazerInterpretacao = (s: SecaoEd) => {
    setOcupada(s.chave);
    iniciar(async () => {
      const r = await interpretar(s.pedido);
      setOcupada(null);
      if (!r.ok) return alterar(s.chave, (x) => ({ ...x, erro: r.erro }));
      alterar(s.chave, (x) => ({
        ...x,
        erro: "",
        explicacao: r.r.explicacao,
        titulo: x.titulo || r.r.titulo,
        modo: r.r.filtro.categorias.some((c) => c.startsWith("pessoal")) ? "pessoal" : x.modo,
        filtro: paraForm(r.r.filtro),
        previa: null,
      }));
      if (alerta && !titulo) setTitulo(r.r.titulo);
    });
  };

  const fazerPrevia = (s: SecaoEd) => {
    setOcupada(s.chave);
    iniciar(async () => {
      const r = await previa(paraFiltro(s.filtro));
      setOcupada(null);
      if (!r.ok) return alterar(s.chave, (x) => ({ ...x, erro: r.erro, previa: null }));
      alterar(s.chave, (x) => ({ ...x, erro: "", previa: r }));
    });
  };

  const fazerSalvar = () => {
    setErro("");
    iniciar(async () => {
      const r = await salvar({
        id: props.inicial?.id,
        titulo: titulo || secoes[0]?.titulo || "Meu alerta",
        descricao,
        pessoal: alerta,
        secoes: secoes.map((s, n) => ({
          id: `secao${n + 1}`,
          titulo: alerta ? titulo || s.titulo || "Alerta" : s.titulo || `Seção ${n + 1}`,
          descricao: "",
          filtro: paraFiltro(s.filtro),
          modo: s.modo,
        })),
      });
      if (!r.ok) return setErro(r.erro);
      router.push(alerta ? "/painel?salvo=1" : `/boletins/${r.slug}?salvo=1`);
      router.refresh();
    });
  };

  return (
    <div>
      <label htmlFor="titulo">{alerta ? "Nome do alerta" : "Nome do boletim"}</label>
      <input id="titulo" type="text" value={titulo} maxLength={120} onChange={(e) => setTitulo(e.target.value)} />
      {!alerta && (
        <>
          <label htmlFor="descricao">
            Descrição <span className="suave">(aparece na página do boletim)</span>
          </label>
          <textarea id="descricao" value={descricao} maxLength={600} onChange={(e) => setDescricao(e.target.value)} />
        </>
      )}

      {secoes.map((s, n) => (
        <fieldset key={s.chave} className="editor-secao">
          {!alerta && <legend>Seção {n + 1}</legend>}
          {!alerta && (
            <>
              <label>Título da seção</label>
              <input type="text" value={s.titulo} maxLength={120} onChange={(e) => alterar(s.chave, (x) => ({ ...x, titulo: e.target.value }))} />
            </>
          )}
          <label>
            O que você quer acompanhar? <span className="suave">(em palavras suas)</span>
          </label>
          <textarea
            value={s.pedido}
            maxLength={1000}
            placeholder="Ex.: meu nome, Maria da Silva Santos · tudo da GEINI · nomeações e exonerações na Secretaria da Saúde · contratos de TI da SEFAZ acima de 1 milhão"
            onChange={(e) => alterar(s.chave, (x) => ({ ...x, pedido: e.target.value }))}
          />
          <div className="linha" style={{ marginTop: 8 }}>
            <button
              type="button"
              disabled={pendente || !props.iaDisponivel || s.pedido.trim().length < 3}
              onClick={() => fazerInterpretacao(s)}
            >
              {ocupada === s.chave && pendente ? "Interpretando…" : "Montar filtro com IA"}
            </button>
            {!props.iaDisponivel && <span className="suave pequeno">IA indisponível: preencha os campos abaixo.</span>}
          </div>
          {s.explicacao && <p className="aviso">{s.explicacao}</p>}
          {s.erro && <p className="erro">{s.erro}</p>}

          <details open={Boolean(s.explicacao) || Boolean(props.inicial)} style={{ marginTop: 14 }}>
            <summary>Critérios do filtro (editáveis)</summary>
            <div className="grade">
              <div>
                <label>
                  Cite alguma destas frases <span className="suave">(uma por linha)</span>
                </label>
                <textarea value={s.filtro.termos_algum} onChange={(e) => alterarFiltro(s.chave, "termos_algum", e.target.value)} />
              </div>
              <div>
                <label>
                  Cite todas estas <span className="suave">(uma por linha)</span>
                </label>
                <textarea value={s.filtro.termos_todos} onChange={(e) => alterarFiltro(s.chave, "termos_todos", e.target.value)} />
              </div>
              <div>
                <label>
                  E não cite <span className="suave">(uma por linha)</span>
                </label>
                <textarea value={s.filtro.termos_nenhum} onChange={(e) => alterarFiltro(s.chave, "termos_nenhum", e.target.value)} />
              </div>
              <div>
                <label>
                  Pasta do índice contém <span className="suave">(unidade ou tipo de ato)</span>
                </label>
                <textarea value={s.filtro.caminho_contem} onChange={(e) => alterarFiltro(s.chave, "caminho_contem", e.target.value)} />
              </div>
              <div>
                <label>
                  Órgãos <span className="suave">(Ctrl+clique para vários)</span>
                </label>
                <select multiple size={7} value={s.filtro.orgaos} onChange={(e) => alterarFiltro(s.chave, "orgaos", multiplos(e))}>
                  {props.orgaos.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label>Tipos de ato</label>
                <select multiple size={7} value={s.filtro.categorias} onChange={(e) => alterarFiltro(s.chave, "categorias", multiplos(e))}>
                  {props.categorias.map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label>Cadernos</label>
                <select multiple size={4} value={s.filtro.cadernos} onChange={(e) => alterarFiltro(s.chave, "cadernos", multiplos(e))}>
                  {CADERNOS.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label>Escalão (nomeações)</label>
                <select value={s.filtro.escalao_max} onChange={(e) => alterarFiltro(s.chave, "escalao_max", e.target.value)}>
                  <option value="">Qualquer</option>
                  <option value="1">Só 1º escalão</option>
                  <option value="2">1º e 2º escalão</option>
                </select>
                <label>Envolve a SEFAZ</label>
                <select value={s.filtro.envolve_sefaz} onChange={(e) => alterarFiltro(s.chave, "envolve_sefaz", e.target.value)}>
                  <option value="">Tanto faz</option>
                  <option value="sim">Sim</option>
                  <option value="nao">Não</option>
                </select>
                <label>Formato</label>
                <select value={s.modo} onChange={(e) => alterar(s.chave, (x) => ({ ...x, modo: e.target.value as SecaoEd["modo"] }))}>
                  <option value="lista">Lista</option>
                  <option value="pessoal">Atos de pessoal, agrupados e com nomes</option>
                </select>
              </div>
            </div>
          </details>

          <div className="linha" style={{ marginTop: 14 }}>
            <button type="button" className="secundario" disabled={pendente} onClick={() => fazerPrevia(s)}>
              {ocupada === s.chave && pendente ? "Buscando…" : "Ver prévia dos últimos 30 dias"}
            </button>
            {!alerta && secoes.length > 1 && (
              <button type="button" className="perigo" onClick={() => setSecoes((xs) => xs.filter((x) => x.chave !== s.chave))}>
                Remover seção
              </button>
            )}
          </div>
          {s.previa && (
            <div className="caixa">
              <p>
                <strong>{s.previa.total}</strong> {s.previa.total === 1 ? "publicação teria chegado" : "publicações teriam chegado"} nos
                últimos 30 dias{s.previa.total > 10 ? " (as 10 mais recentes abaixo)" : ""}.
              </p>
              {s.previa.itens.map((i) => (
                <div key={i.id} className="item">
                  <a className="titulo" href={`/publicacoes/${i.id}`} target="_blank" rel="noopener">
                    {i.resumo ?? i.titulo}
                  </a>
                  <div className="meta">
                    {i.data.split("-").reverse().join("/")} · {i.orgao ?? i.caderno}
                  </div>
                </div>
              ))}
              <p className="pequeno suave">
                Tipos de ato e “envolve a SEFAZ” dependem da classificação por IA, que só existe para as edições processadas desde a
                entrada do serviço.
              </p>
            </div>
          )}
        </fieldset>
      ))}

      {!alerta && secoes.length < 12 && (
        <p>
          <button type="button" className="secundario" onClick={() => setSecoes((xs) => [...xs, novaSecao()])}>
            Adicionar seção
          </button>
        </p>
      )}
      {erro && <p className="erro">{erro}</p>}
      <p style={{ marginTop: 20 }}>
        <button type="button" disabled={pendente} onClick={fazerSalvar}>
          {pendente && !ocupada ? "Salvando…" : alerta ? "Salvar alerta" : "Salvar boletim"}
        </button>
      </p>
      {!alerta && (
        <p className="pequeno suave">
          O boletim fica acessível a quem tiver o link. Para aparecer no catálogo, ele passa pela moderação do administrador.
        </p>
      )}
    </div>
  );
}
