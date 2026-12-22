/** Datas no fuso da Bahia (America/Bahia, UTC−3, sem horário de verão). */
export const FUSO = "America/Bahia";

/** Data de hoje na Bahia, AAAA-MM-DD. */
export function hojeNaBahia(agora: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    agora,
  );
}

export function somarDias(data: string, dias: number): string {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Todas as datas de `inicio` a `fim`, inclusive. */
export function intervaloDeDatas(inicio: string, fim: string): string[] {
  const saida: string[] = [];
  for (let d = inicio; d <= fim; d = somarDias(d, 1)) saida.push(d);
  return saida;
}

/** 0 = domingo … 6 = sábado */
export function diaDaSemana(data: string): number {
  return new Date(`${data}T12:00:00Z`).getUTCDay();
}

export function validarData(data: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || Number.isNaN(Date.parse(`${data}T00:00:00Z`))) {
    throw new Error(`Data inválida: ${data} (use AAAA-MM-DD)`);
  }
  return data;
}

const MESES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];
const DIAS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

/** "terça-feira, 22 de dezembro de 2026" */
export function dataPorExtenso(data: string): string {
  const [a, m, d] = data.split("-").map(Number);
  return `${DIAS[diaDaSemana(data)]}, ${d} de ${MESES[m - 1]} de ${a}`;
}

/** "22/12/2026" */
export function dataCurta(data: string): string {
  const [a, m, d] = data.split("-");
  return `${d}/${m}/${a}`;
}
