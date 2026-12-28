// Lee el PDF de la nómina en el propio móvil. Solo saca mes, conceptos e importes: ningún dato personal.
import { toWords } from './roster-pdf.js';

const DEVENGOS = [['base', /SALARIO BASE/], ['paga', /PRORRATA|P\.? ?EXTRA/], ['fraccionada', /FRACC/], ['transporte', /TRANSPORTE/], ['manutencion', /MANUTENCION/],
  ['multitask', /MULTI/], ['ftp', /FTP|PLUS FIJO TIEMPO PARCIAL/], ['turnicidad', /TURNICIDAD/], ['supervision', /SUPERVIS/], ['jefatura', /JEFATURA|AGENTE JEFE/],
  ['irregular', /IRREGULAR/], ['productividad', /PRODUCTIVIDAD/], ['complementaria', /COMPLEMENTARIA/], ['perentoriaNoche', /PERENTORIA.*NOC/], ['perentoria', /PERENTORIA/],
  ['extra', /EXTRA/], ['vacaciones', /VACAC/], ['festivo', /FESTIVO/], ['domingo', /DOMINGO/], ['madrugue', /MADRUG/], ['noche', /NOCTURN/]];
const DEDUCCIONES = [['cc', /CONTINGENCIAS COMUNES/], ['desempleo', /DESEMPLEO/], ['fp', /FORMACION PROF/], ['mei', /EQUIDAD/], ['irpf', /I\.?R\.?P\.?F/]];

const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
const MONEY = /^-?\d{1,3}(\.\d{3})*,\d{2}-?$/;
const amount = s => (s.includes('-') ? -1 : 1) * Number(s.replace(/-/g, '').replace(/\./g, '').replace(',', '.'));
const sum = (a, b) => Math.round(((a ?? 0) + b) * 100) / 100;

export function parsePayslip(words) {
  const rows = [];
  for (const w of [...words].sort((a, b) => a.y - b.y)) {
    const row = rows.at(-1);
    if (row && w.y - row.y < 3) row.words.push(w); else rows.push({ y: w.y, words: [w] });
  }
  for (const r of rows) { r.words.sort((a, b) => a.x - b.x); r.text = plain(r.words.map(w => w.str).join(' ')); }
  const period = rows.map(r => r.text.match(/DE \d\d\/(\d\d)\/(\d\d) A /)).find(Boolean);
  const head = rows.findIndex(r => r.text.includes('CONCEPTO') && r.text.includes('DEDUCCIONES'));
  if (!period || head < 0) throw new Error('No parece una nómina de Azul Handling, o es un escaneo sin texto.');
  const column = name => rows[head].words.find(w => plain(w.str) === name).x;
  const middle = (column('DEVENGOS') + column('DEDUCCIONES')) / 2;
  const amounts = {}, unknown = [];
  let irpfRate = null;
  for (const r of rows.slice(head + 1)) {
    if (/TOTAL|RECIBOS SALARIALES/.test(r.text)) break;
    const money = r.words.filter(w => MONEY.test(w.str));
    if (!money.length) continue;
    const last = money.at(-1);
    const label = r.words.filter(w => !MONEY.test(w.str) && w.str !== '%').map(w => w.str).join(' ');
    const deduction = last.x > middle;
    const id = (deduction ? DEDUCCIONES : DEVENGOS).find(([, re]) => re.test(plain(label)))?.[0];
    if (!id) { unknown.push({ label, amount: amount(last.str) }); continue; }
    amounts[id] = sum(amounts[id], amount(last.str));
    if (id === 'irpf' && money.length > 1) irpfRate = amount(money.at(-2).str);
  }
  const net = rows.find(r => r.text.includes('LIQUIDO A PERCIBIR'))?.words.filter(w => MONEY.test(w.str)).at(-1);
  if (net) amounts.liquido = amount(net.str);
  return { month: `20${period[2]}-${period[1]}`, amounts, unknown, irpfRate };
}

export async function readPayslip(data) {
  const pdfjs = await import('../vendor/pdfjs/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  const doc = await pdfjs.getDocument({ data }).promise;
  try {
    const page = await doc.getPage(1);
    return parsePayslip(toWords((await page.getTextContent()).items, page.getViewport({ scale: 1 }).height));
  } finally {
    doc.destroy?.();
  }
}
