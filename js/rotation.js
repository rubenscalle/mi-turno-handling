// Rellena el calendario repitiendo bloques de días (un bloque sin tramos son libres).
// Solo escribe en días vacíos o puestos por una rotación anterior (rot).
export function rotate(days, { start, until, blocks }) {
  const cycle = blocks.flatMap(b => Array(b.count).fill(b.segments));
  const out = {};
  if (!cycle.length) return out;
  const d = new Date(start + 'T12:00:00Z');
  for (let i = 0; i < 731; i++, d.setUTCDate(d.getUTCDate() + 1)) {
    const date = d.toISOString().slice(0, 10);
    if (date > until) break;
    if (days[date] && !days[date].rot) continue;
    const segments = cycle[i % cycle.length].map(s => ({ ...s }));
    out[date] = segments.length ? { date, segments, rot: true } : { date, type: 'libre', segments, rot: true };
  }
  return out;
}
