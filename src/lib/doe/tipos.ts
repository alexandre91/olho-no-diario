/** Uma edição do DOE-BA (principal, suplemento ou extra). */
export type EdicaoDoe = {
  id: number;
  /** Data da edição, AAAA-MM-DD. */
  data: string;
  numero: number;
  suplemento: boolean;
  tipo: string;
  paginas: number | null;
};

/** Uma matéria como aparece no índice da edição ("HTML Acesso sem Cadastro"). */
export type MateriaIndice = {
  /** `identificador` / `data-materia-id`: chave usada em publicacoes_ver_conteudo. */
  id: number;
  dataId: number | null;
  protocolo: string | null;
  titulo: string;
  /** Caminho na árvore do índice, do caderno ao tipo de ato. Ex.: ["EXECUTIVO", "SECRETARIA DA FAZENDA", "Outros"]. */
  caminho: string[];
  /** Posição da matéria no índice (ordem de publicação). */
  ordem: number;
};

export type Publicacao = MateriaIndice & {
  edicaoId: number;
  data: string;
  texto: string;
  /** SHA-256 do texto, para detectar mudanças entre coletas. */
  hash: string;
};

export type FalhaColeta = { id: number; erro: string };

/** Formato do arquivo aberto: um JSON por edição. */
export type EdicaoColetada = {
  fonte: "doe-ba";
  versao: 1;
  edicao: EdicaoDoe;
  coletadaEm: string;
  publicacoes: Publicacao[];
  falhas: FalhaColeta[];
};
