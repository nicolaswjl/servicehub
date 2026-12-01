// Gera CSV pensado para abrir no Excel em português do Brasil:
//  - separador ";" (o Excel brasileiro usa vírgula como decimal, então não pode usar "," como separador);
//  - BOM no início (﻿), para os acentos aparecerem certos;
//  - quebra de linha \r\n.
// Segurança ("CSV injection"): se um texto começa com = + - @ o Excel pode tratá-lo como FÓRMULA.
// Por isso colocamos um apóstrofo na frente desses textos (campos digitados por usuários).
const SEPARATOR = ';';

export function csvCell(value) {
  if (value === null || value === undefined) return '';
  let text = value instanceof Date ? value.toISOString() : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  // Aspas duplas são dobradas; células com separador, aspas ou quebra de linha vão entre aspas.
  if (/[";\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

// Valores monetários ("50.00") ficam com vírgula decimal ("50,00") para o Excel entender como número.
// Não passa por csvCell com a proteção acima, pois valores negativos ("-70.50") são números legítimos.
export const csvMoney = (value) => String(value).replace('.', ',');

// columns: [{ header: 'Data', value: (row) => ..., money?: true }]
export function toCsv(columns, rows) {
  const header = columns.map((c) => csvCell(c.header)).join(SEPARATOR);
  const lines = rows.map((row) =>
    columns
      .map((c) => {
        const v = c.value(row);
        return c.money ? csvMoney(v ?? '') : csvCell(v);
      })
      .join(SEPARATOR),
  );
  return `﻿${[header, ...lines].join('\r\n')}\r\n`;
}
