// Lee el PDF del cuadrante en el propio móvil: texto con pdf.js y el color de cada casilla sobre la página dibujada.
import { parseRoster, header } from './roster.js';

// Trozos de texto de pdf.js -> palabras {str, x (centro), y (desde arriba)}, como las espera parseRoster.
export function toWords(items, pageHeight) {
  const parts = [];
  for (const it of items) {
    const per = it.width / (it.str.length || 1);
    for (const m of it.str.matchAll(/\S+/g)) {
      parts.push({ str: m[0], x0: it.transform[4] + m.index * per, x1: it.transform[4] + (m.index + m[0].length) * per, y: pageHeight - it.transform[5] - it.height });
    }
  }
  parts.sort((a, b) => Math.round(a.y) - Math.round(b.y) || a.x0 - b.x0);
  const words = [];
  for (const p of parts) {
    const last = words.at(-1);
    if (last && Math.abs(last.y - p.y) < 1 && p.x0 - last.x1 < 0.8 && p.x0 >= last.x0) { last.str += p.str; last.x1 = p.x1; } else words.push({ ...p });
  }
  return words.map(w => ({ str: w.str.replace(/\.+$/, ''), x: (w.x0 + w.x1) / 2, y: w.y }));
}

// Solo colores comprobados en cuadrantes reales; cualquier otro se avisa para marcarlo a mano.
const COLOURS = [['vacaciones', 255, 255, 0], ['sindical', 255, 192, 0], ['cambio', 166, 166, 166], ['formacion', 240, 0, 147], ['curso', 0, 176, 240], ['baja', 112, 48, 160], ['tarde', 99, 37, 35], ['', 255, 255, 255]];
export function colourMark([r, g, b]) {
  const found = COLOURS.find(([, x, y, z]) => Math.abs(r - x) + Math.abs(g - y) + Math.abs(b - z) < 24);
  return found ? found[0] : '?';
}

export const segmentsOf = d => [{ start: d.start, end: d.end }, ...(d.start2 ? [{ start: d.start2, end: d.end2 }] : [])];
const sameSegments = (a, b) => a.length === b.length && a.every((s, i) => s.start === b[i].start && s.end === b[i].end);

// Días del PDF sobre los ya guardados del mes. list: [{day, start?, end?, start2?, end2?, mark}]
// Lo apuntado o cambiado a mano (ni del PDF ni de una rotación) se respeta, salvo que se pida sustituirlo.
export function importDays(days, month, list, overwrite = false) {
  const set = {};
  let replaced = 0;
  const kept = [];
  for (const item of list) {
    const { day, start, end, mark } = item;
    const date = `${month}-${String(day).padStart(2, '0')}`;
    // casilla sin horario en blanco, gris o sin color reconocido: día libre
    const off = !start && ['', 'cambio', '?'].includes(mark);
    if (!start && !off && mark !== 'vacaciones') continue;
    const old = days[date];
    if (old && !old.pdf && !old.rot && !overwrite) {
      const same = off ? old.type === 'libre' : mark === 'vacaciones' ? old.type === 'vacaciones' : sameSegments(old.segments, segmentsOf(item));
      if (!same) kept.push(day);
      continue;
    }
    if (old) replaced++;
    if (off) { set[date] = { date, type: 'libre', segments: [], pdf: true }; continue; }
    if (mark === 'vacaciones') {
      // las horas que trae la casilla de vacaciones cuentan para la jornada del mes a tiempo parcial
      const clock = t => +t.slice(0, 2) * 60 + +t.slice(3);
      const vacMin = start && end ? segmentsOf(item).reduce((n, s) => n + (clock(s.end) - clock(s.start) + 1440) % 1440, 0) : old?.vacMin;
      set[date] = { date, type: 'vacaciones', segments: [], pdf: true, ...(vacMin && { vacMin }) };
      continue;
    }
    const segments = segmentsOf(item);
    const next = { date, segments, pdf: true };
    for (const k of ['extraMin', 'perentoriaMin', 'perentoriaNocheMin', 'holiday', 'holidayNext', 'holidayManual']) if (old?.[k] !== undefined) next[k] = old[k];
    if (mark && mark !== '?') next.tag = mark;
    else if (old?.tag && sameSegments(old.segments, segments)) next.tag = old.tag;
    set[date] = next;
  }
  const remove = Object.keys(days).filter(d => d.startsWith(month) && days[d].pdf && !set[d] && !kept.includes(+d.slice(8)));
  return { set, remove, replaced, kept };
}

const SCALE = 2;
function modeColour(ctx, x0, y0, x1, y1) {
  const { data } = ctx.getImageData(Math.round(x0 * SCALE), Math.round(y0 * SCALE), Math.round((x1 - x0) * SCALE), Math.round((y1 - y0) * SCALE));
  const seen = new Map();
  for (let i = 0; i < data.length; i += 4) { const k = `${data[i]},${data[i + 1]},${data[i + 2]}`; seen.set(k, (seen.get(k) ?? 0) + 1); }
  return [...seen].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number);
}

export async function readRoster(data, query) {
  const pdfjs = await import('../vendor/pdfjs/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  const doc = await pdfjs.getDocument({ data }).promise;
  try {
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      pages.push({ items: toWords((await page.getTextContent()).items, page.getViewport({ scale: 1 }).height) });
    }
    const { month, matches } = parseRoster(pages, query);
    const { cols } = header(pages);
    const width = (cols.at(-1).x - cols[0].x) / (cols.length - 1);
    const out = [];
    for (const m of matches.filter(m => m.shifts.length).slice(0, 5)) {
      const page = await doc.getPage(m.page + 1);
      const viewport = page.getViewport({ scale: SCALE });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width; canvas.height = viewport.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      const y = m.shifts[0].y;
      const days = cols.map(c => {
        const shift = m.shifts.find(s => s.day === c.day);
        const mark = colourMark(modeColour(ctx, c.x - width * 0.35, y - 1, c.x + width * 0.35, y + 14));
        if (!shift) return { day: c.day, mark };
        const { x, y: _, ...hours } = shift;
        return { ...hours, mark };
      });
      // total de horas impreso al final de la fila, para que el usuario compruebe la lectura
      // si la fila trae también un porcentaje, las horas son el número de más a la derecha
      const total = pages[m.page].items.filter(i => i.x > cols.at(-1).x + width / 2 && Math.abs(i.y - y - 3) < 8 && /^\d{2,3},\d\d$/.test(i.str)).sort((a, b) => b.x - a.x)[0];
      out.push({ name: m.name, days, total: total ? +total.str.replace(',', '.') : null });
    }
    return { month, matches: out };
  } finally {
    doc.destroy?.();
  }
}
