// Reads CSV and TSV text into rows. Used by the page and by the server.
export function parseTable(text, { limit = Infinity } = {}) {
  const first = text.slice(0, text.search(/[\r\n]|$/));
  const count = (mark) => first.split(mark).length;
  const mark = ['\t', ';', ','].reduce((best, m) => (count(m) > count(best) ? m : best), ',');
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const endCell = () => {
    row.push(cell);
    cell = '';
  };
  const endRow = () => {
    endCell();
    if (row.length > 1 || row[0] !== '') rows.push(row);
    row = [];
  };
  for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length && rows.length < limit; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === mark) endCell();
    else if (c === '\n') endRow();
    else if (c !== '\r') cell += c;
  }
  if (rows.length < limit && (cell || row.length)) endRow();
  return rows;
}
