// Lee un cuadrante: una fila por persona, una columna por día y, en cada celda, entrada arriba y salida abajo.
const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
const DAY = /^(\d{1,2})[./](\d{1,2})$/;
const TIME = /^([01]?\d|2[0-3]):[0-5]\d$/;

export function header(pages) {
  for (const p of pages) {
    const found = p.items.map(i => [DAY.exec(i.str.trim()), i]).filter(([m]) => m);
    if (found.length >= 25) return { month: +found[0][0][2], cols: found.map(([m, i]) => ({ day: +m[1], x: i.x })) };
  }
  throw new Error('No reconozco este PDF como un cuadrante: no encuentro la fila de días.');
}

export function parseRoster(pages, query) {
  const { month, cols } = header(pages);
  const words = norm(query).split(/[\s,]+/).filter(Boolean);
  if (!words.length) return { month, matches: [] };
  const width = (cols.at(-1).x - cols[0].x) / (cols.length - 1);
  const left = cols[0].x - width / 2;
  const matches = [];
  pages.forEach((p, page) => {
    // filas: texto a la izquierda de la primera columna, agrupado por altura
    const rows = [];
    for (const i of p.items.filter(i => i.x < left && !TIME.test(i.str.trim())).sort((a, b) => a.y - b.y || a.x - b.x)) {
      const row = rows.find(r => Math.abs(r.y - i.y) < 3);
      if (row) row.parts.push(i); else rows.push({ y: i.y, parts: [i] });
    }
    const times = p.items.filter(i => TIME.test(i.str.trim()));
    for (const row of rows) {
      const name = row.parts.sort((a, b) => a.x - b.x).map(i => i.str).join(' ').replace(/\s+/g, ' ').trim();
      const tokens = norm(name).split(/[\s,]+/);
      // vale el principio de cada palabra; un apellido completo no debe valer para otro más largo si hay uno exacto
      if (!words.every(w => tokens.some(t => t.startsWith(w)))) continue;
      const exact = words.filter(w => tokens.includes(w)).length;
      const mine = times.filter(t => rows.every(o => Math.abs(t.y - row.y) <= Math.abs(t.y - o.y)) && Math.abs(t.y - row.y) < 12);
      const shifts = cols.map(c => {
        let cell = mine.filter(t => Math.abs(t.x - c.x) < width / 2).sort((a, b) => a.y - b.y);
        // turno partido: cuatro horas apiladas y juntas en la misma casilla
        const split = cell.length === 4 && cell.every((t, i) => !i || t.y - cell[i - 1].y < 7);
        // según el lector de PDF, asoma una hora de la fila vecina: se queda con las pegadas a esta
        if (cell.length > 2 && !split) cell = cell.filter(t => Math.abs(t.y - row.y) < 9);
        if (cell.length !== 2 && !split) return null;
        const hhmm = s => s.trim().padStart(5, '0');
        // y: altura de la primera línea de una casilla normal, para buscar el color y el total
        return { day: c.day, start: hhmm(cell[0].str), end: hhmm(cell[1].str), ...(split && { start2: hhmm(cell[2].str), end2: hhmm(cell[3].str) }), x: cell[0].x, y: cell[0].y + (split ? 2 : 0) };
      }).filter(Boolean);
      matches.push({ name, page, shifts, exact });
    }
  });
  const best = Math.max(0, ...matches.map(m => m.exact));
  return { month, matches: matches.filter(m => m.exact === best) };
}
