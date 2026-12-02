/**
 * Leitor de CSV (planilha exportada do Excel ou do Google Planilhas).
 * Aceita vírgula, ponto e vírgula (padrão do Excel em português) ou tab, campos
 * entre aspas com quebra de linha e aspas duplicadas (""), BOM do UTF-8 e
 * linhas terminadas em \r\n. Função pura, testável sem navegador.
 */

export type CsvDelimiter = "," | ";" | "\t";

/** Separador mais provável, olhando a primeira linha (fora de aspas). */
export function detectDelimiter(text: string): CsvDelimiter {
  const counts: Record<CsvDelimiter, number> = { ",": 0, ";": 0, "\t": 0 };
  let quoted = false;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && (ch === "\n" || ch === "\r")) break;
    else if (!quoted && ch in counts) counts[ch as CsvDelimiter] += 1;
  }
  return (Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0] as CsvDelimiter) ?? ",";
}

/** Linhas do CSV (cada uma com as células já sem aspas). Linhas totalmente vazias saem. */
export function parseCsv(input: string, delimiter: CsvDelimiter = detectDelimiter(input)): string[][] {
  const text = input.replace(/^﻿/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"' && cell === "") {
      quoted = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

/** Monta um CSV (separado por ponto e vírgula, como o Excel em português abre direto). */
export function toCsv(rows: string[][], delimiter: CsvDelimiter = ";"): string {
  const escape = (v: string) => (/[";,\t\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return rows.map((r) => r.map(escape).join(delimiter)).join("\r\n") + "\r\n";
}
