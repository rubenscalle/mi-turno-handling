import { tarifaFor } from './tarifas.js';

const mins = t => { const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(t ?? ''); return m ? +m[1] * 60 + +m[2] : NaN; };
const fmtPct = n => n.toLocaleString('es-ES', { maximumFractionDigits: 2 });
const isSunday = (date, offset) => { const [y, m, d] = date.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + offset)).getUTCDay() === 0; };

// Tramos en minutos desde las 00:00 del día de entrada (horas de reloj).
// Un segundo tramo que empieza antes que el primero es del día siguiente.
function intervals(day) {
  let first;
  return day.segments.map(({ start, end }) => {
    let a = mins(start), b = mins(end);
    if (first === undefined) first = a; else if (a < first) a += 1440;
    while (b <= a) b += 1440;
    return [a, b];
  });
}

export function validateDay(day) {
  const s = day.segments ?? [];
  if (s.length < 1 || s.length > 2) return 'Pon uno o dos tramos.';
  if (s.some(x => isNaN(mins(x.start)) || isNaN(mins(x.end)))) return 'Hay una hora vacía o mal escrita.';
  if (s.some(x => x.start === x.end)) return 'La entrada y la salida no pueden ser iguales.';
  if (s.length === 2) {
    const [[a0, e0], [a1, e1]] = intervals(day);
    const nextDay = a1 >= 1440;
    if (a1 < e0 || e1 > a0 + 1440 || (nextDay && a1 - e0 > 480)) return 'Los dos tramos se solapan o están desordenados.';
  }
  return null;
}

export function dayUnits(day) {
  const iv = intervals(day);
  let nightMin = 0, holidayMin = 0, sundayMin = 0;
  for (const [a, b] of iv) for (let t = a; t < b; t++) {
    const clock = t % 1440;
    if (clock >= 1320 || clock < 360) nightMin++;
    const offset = Math.floor(t / 1440);
    if (isSunday(day.date, offset)) sundayMin++;
    else if (offset ? day.holidayNext : day.holiday) holidayMin++;
  }
  const covers = (a, b, from, to) => [0, 1440].some(o => a <= from + o && b >= to + o);
  const gap = iv.length === 2 ? iv[1][0] - iv[0][1] : 0;
  return {
    nightMin, holidayMin, sundayMin,
    madrugue: iv.length > 0 && iv[0][0] >= 120 && iv[0][0] <= 415,
    transporte: iv.length > 0,
    manutencion: iv.some(([a, b]) => b - a >= 360 && (covers(a, b, 840, 960) || covers(a, b, 1260, 1380))),
    splitTier: gap <= 0 ? null : gap <= 240 ? 0 : gap <= 420 ? 1 : 2,
  };
}

const cents = x => Math.round(x * 100);

// Jornada anual (art. 31): 1712 h a tiempo completo, en proporción a tiempo parcial.
export const annualHours = ({ contract, jornada }) => contract !== 'parcial' ? 1712 : jornada ? cents(17.12 * jornada) / 100 : null;

const shiftMinutes = day => intervals(day).reduce((m, [from, to]) => m + to - from, 0);

// Marcas del cuadrante: con baja o permiso no hay pluses pero las horas cuentan; con falta o suspensión, ni una cosa ni otra.
const UNPAID = ['falta', 'suspension'];
const ABSENT = ['baja', 'accidente', 'permiso', ...UNPAID];

// Horas de turno apuntadas en el año hasta una fecha; los turnos futuros aún no cuentan.
export const yearMinutes = (days, year, upTo) =>
  days.filter(d => d.date.startsWith(year) && d.date <= upTo && d.segments?.length && !UNPAID.includes(d.tag)).reduce((a, d) => a + shiftMinutes(d), 0);

export const turnicidadAllowed = p => p.contract !== 'parcial' && !p.temporal;

export function monthSummary(days, month, profile, overrides = {}, rateYear = +month.slice(0, 4)) {
  // bloqueada por decisión del autor mientras la empresa no la pague y haya reclamaciones (sentencia 16/2026)
  const f = { ...profile.fixed, ...(!turnicidadAllowed(profile) && { turnicidad: false }) };
  if (f.turnicidad && f.irregular) throw new Error('Turnicidad y jornada irregular no se cobran a la vez (art. 26.10).');
  if (f.turnicidad && f.ftp) throw new Error('Turnicidad y plus FTP no se cobran a la vez (art. 26.11).');
  const { tarifa: t, year, fallback } = tarifaFor(rateYear, overrides);
  const list = days.filter(d => d.date.startsWith(month) && d.segments?.length && !ABSENT.includes(d.tag));
  const lines = [];
  const add = (id, label, qty, unit, amountCents, article, note) => {
    if (amountCents) lines.push({ id, label, qty, unit, amount: amountCents / 100, article, ...(note && { note }) });
  };
  const sum = { nightMin: 0, holidayMin: 0, sundayMin: 0, madrugue: 0, transporte: 0, manutencion: 0, extra: 0, perentoria: 0, perentoriaNoche: 0, complementaria: 0, split: [0, 0, 0] };
  for (const d of list) {
    const u = dayUnits(d);
    for (const k of ['nightMin', 'holidayMin', 'sundayMin', 'madrugue', 'transporte', 'manutencion']) sum[k] += Number(u[k]);
    if (u.splitTier !== null) sum.split[u.splitTier]++;
    sum.extra += d.extraMin || 0;
    sum.complementaria += d.complementariaMin || 0;
    sum.perentoria += d.perentoriaMin || 0;
    sum.perentoriaNoche += d.perentoriaNocheMin || 0;
  }
  const hours = (id, label, min, price, article) => add(id, label, min / 60, 'h', Math.round(min * cents(price) / 60), article);
  // la nómina corta las horas de estos pluses a dos decimales antes de multiplicar, sin redondear
  const cut = (id, label, min, price, article) => {
    const centi = Math.floor(min * 100 / 60);
    add(id, label, centi / 100, 'h', Math.round(centi * cents(price) / 100), article);
  };
  const perDay = (id, label, n, price) => add(id, label, n, 'día', n * cents(price), 'art. 26');
  cut('noche', 'Nocturnidad', sum.nightMin, t.noche, 'art. 26.1');
  cut('festivo', 'Festivo', sum.holidayMin, t.festivo, 'art. 26.4');
  cut('domingo', 'Domingo', sum.sundayMin, t.domingo, 'art. 26.5');
  perDay('madrugue', 'Madrugue', sum.madrugue, t.madrugue);
  perDay('transporte', 'Transporte', sum.transporte, t.transporte);
  perDay('manutencion', 'Manutención', sum.manutencion, t.manutencion);
  const n = sum.split[0] + sum.split[1] + sum.split[2];
  add('fraccionada', 'Jornada fraccionada', n, 'día', sum.split.reduce((acc, c, i) => acc + c * cents(t.fraccionada[i]), 0), 'art. 26.6', 'Tramo según la interrupción: interpretación por confirmar');
  hours('extra', 'Horas extraordinarias', sum.extra, t.extra[profile.group][profile.level], 'art. 36');
  hours('complementaria', 'Horas complementarias especiales', sum.complementaria, t.complementaria[profile.group][profile.level], 'art. 19');
  hours('perentoria', 'Horas perentorias', sum.perentoria, t.perentoria[profile.group][profile.level], 'art. 36');
  hours('perentoriaNoche', 'Horas perentorias nocturnas', sum.perentoriaNoche, (cents(t.perentoria[profile.group][profile.level]) + cents(t.nocheEnPerentoria)) / 100, 'art. 36 y 26.1');
  // los fijos del mes se cobran también de vacaciones
  if (list.length || days.some(d => d.date.startsWith(month) && d.type === 'vacaciones')) {
    if (f.turnicidad) {
      // un cambio de turno no lo programa la empresa: ese horario no cuenta como turno distinto (art. 26.11)
      const shifts = profile.shiftCount ?? new Set(list.filter(d => d.tag !== 'cambio').map(d => d.segments.map(s => s.start + '-' + s.end).join('+'))).size;
      if (shifts >= 2) add('turnicidad', `Turnicidad (${shifts} turnos)`, 1, 'mes', cents(t.turnos[Math.min(shifts, 5)]), 'art. 26.11',
        undefined);
    }
    for (const [key, label, article] of [['supervision', 'Supervisión', 'art. 26.12'], ['jefatura', 'Agente jefe / jefatura', 'art. 26.12'], ['ftp', 'Plus FTP', 'art. 26.13'], ['irregular', 'Jornada irregular', 'art. 26.10']]) {
      // las nóminas pagan la supervisión en proporción a los días de salario base (30 = mes completo); jefatura, por ser del mismo artículo
      const base = key === 'supervision' || key === 'jefatura' ? profile.baseDays?.[month] ?? 30 : 30;
      // el plus FTP va en proporción a la jornada de ese mes (art. 26.13)
      const share = key === 'ftp' && profile.contract === 'parcial' ? jornadaFor(days, profile, month).value ?? 100 : 100;
      if (f[key]) add(key, share === 100 ? label : `${label} (${fmtPct(share)} %)`, base === 30 ? 1 : base, base === 30 ? 'mes' : 'día', Math.round(cents(t[key]) * base / 30 * share / 100), article,
        profile.contract === 'parcial' && !['irregular', 'ftp'].includes(key) ? 'A tiempo parcial se cobra en proporción a tu jornada: ajusta el importe en Perfil' : undefined);
    }
  }
  // art. 26.15: depende de haber hecho las funciones ese mes, así que exige turnos
  if (f.multitask && list.length && !days.some(d => d.date.startsWith(month) && d.tag === 'falta')) add('multitask', 'Plus multi-tasking', 1, 'mes', cents(t.multitask), 'art. 26.15');
  // art. 26.14: trimestral; se genera en el último mes del trimestre y se cobra en enero, abril, julio y octubre.
  // Salvo que se indique otra cosa, se cuenta completa.
  const pct = /-(03|06|09|12)$/.test(month) ? profile.productivity?.[month] ?? 70 : 0;
  if (pct) add('productividad', `Productividad trimestral (${pct} %)`, 1, 'trimestre', Math.round(cents(t.productividad) * pct / 100), 'art. 26.14');
  if (year === 2026 && profile.group !== 'aux') {
    for (const l of lines) if (['extra', 'complementaria', 'perentoria', 'perentoriaNoche'].includes(l.id) && !l.note) l.note = 'Precio estimado: 2025 con la subida de 2026, sin confirmar con una tabla';
  }
  const workedMin = list.reduce((a, d) => a + shiftMinutes(d), 0);
  return { workedMin, workedDays: list.length, lines, total: lines.reduce((a, l) => a + cents(l.amount), 0) / 100, tarifaYear: year, fallback };
}

// Art. 37: variables de enero a diciembre / 11 / 30 = valor del día; se cobra en marzo del año siguiente.
// Contrastado con el recibo "variables vacaciones 2025": cuentan noche, festivo, domingo y madrugue.
// Fraccionada no apareció en ese año: se incluye por ser también un plus por horario (sin confirmar).
const VACATION_IDS = ['noche', 'festivo', 'domingo', 'madrugue', 'fraccionada'];
export function vacationPay(days, year, profile, overrides = {}) {
  // 30 días naturales (art. 37), no solo los turnos marcados; el perfil permite otra cifra
  const count = profile.vacationDays ?? 30;
  let base = 0;
  for (let m = 1; m <= 12; m++) {
    for (const l of monthSummary(days, `${year}-${String(m).padStart(2, '0')}`, { ...profile, fixed: {} }, overrides).lines) {
      if (VACATION_IDS.includes(l.id)) base += cents(l.amount);
    }
  }
  return { days: count, base: base / 100, perDay: Math.round(base / 330) / 100, total: Math.round(base * count / 330) / 100 };
}

// Lo que se cobra al mes siguiente de generarlo (art. 28 y 26.15); el resto de fijos, en el propio mes.
export const NEXT_MONTH = ['noche', 'festivo', 'domingo', 'madrugue', 'transporte', 'manutencion', 'fraccionada', 'extra', 'complementaria', 'perentoria', 'perentoriaNoche', 'multitask', 'productividad', 'turnicidad'];

export function payslip(days, month, profile, overrides = {}) {
  const [y, m] = month.split('-').map(Number);
  const prev = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
  // los variables se pagan con los precios del año de la nómina (enero paga diciembre a precio nuevo)
  const lines = [
    ...monthSummary(days, prev, profile, overrides, y).lines.filter(l => NEXT_MONTH.includes(l.id)),
    ...monthSummary(days, month, profile, overrides).lines.filter(l => !NEXT_MONTH.includes(l.id)),
  ];
  if (m === 3) {
    const v = vacationPay(days, String(y - 1), profile, overrides);
    if (v.base) lines.push({ id: 'vacaciones', label: `Variable de vacaciones ${y - 1}`, amount: v.total, article: 'art. 37' });
  }
  return { prev, lines, total: lines.reduce((a, l) => a + cents(l.amount), 0) / 100 };
}

export function yearSummary(days, year, profile, overrides = {}) {
  const mine = days.filter(d => d.date.startsWith(year));
  const months = [...new Set(mine.filter(d => d.segments?.length).map(d => d.date.slice(0, 7)))].sort().map(month => {
    const s = monthSummary(days, month, profile, overrides);
    return { month, workedMin: s.workedMin, total: s.total };
  });
  const tags = {};
  for (const d of mine.filter(d => d.tag)) {
    const t = tags[d.tag] ??= { days: 0, min: 0 };
    t.days++; t.min += shiftMinutes(d);
  }
  return {
    months, tags,
    workedMin: months.reduce((a, m) => a + m.workedMin, 0),
    total: months.reduce((a, m) => a + cents(m.total), 0) / 100,
    vacationMarked: mine.filter(d => d.type === 'vacaciones').length,
  };
}

// Cuotas del trabajador en %. Desempleo: 1,55 indefinido, 1,60 temporal.
const contributions = p => [['Contingencias comunes', 4.70, 'cc'], ['Desempleo', p.temporal ? 1.60 : 1.55, 'desempleo'], ['Formación profesional', 0.10, 'fp'], ['Mecanismo de equidad', 0.15, 'mei']];

// IRPF de un mes: el apuntado ese mes; si no, el del último mes anterior que lo tenga; si no, el inicial.
export function irpfFor(profile, month) {
  const last = Object.keys(profile.irpfMonth ?? {}).filter(k => k <= month).sort().pop();
  return last ? profile.irpfMonth[last] : profile.irpf ?? null;
}

// Horas de vacaciones del mes: a tiempo completo, 8 h por día; a tiempo parcial, las que se hayan puesto en cada día.
export function vacationMinutes(days, profile, month) {
  const list = days.filter(d => d.date.startsWith(month) && d.type === 'vacaciones');
  if (profile.contract !== 'parcial') return { minutes: list.length * 480, missing: 0 };
  return { minutes: list.reduce((a, d) => a + (d.vacMin ?? 0), 0), missing: list.filter(d => !d.vacMin).length };
}

// Jornada de un mes a tiempo parcial: la escrita a mano; si no, las horas del calendario sobre
// 155,63 (jornada completa de un mes en la nómina); sin turnos, la del contrato.
// Las bajas y permisos cuentan (la baja se descuenta aparte, en días de salario); las vacaciones, con las horas apuntadas en cada día.
export function jornadaFor(days, profile, month) {
  if (profile.contract !== 'parcial') return { value: 100, source: 'completa' };
  const own = profile.jornadaMonth?.[month];
  if (own !== undefined) return { value: own, source: 'mano' };
  const vacation = vacationMinutes(days, profile, month);
  const minutes = yearMinutes(days, month, '9999') + vacation.minutes;
  if (minutes) {
    const hours = minutes / 60;
    return { value: Math.min(100, Math.round(hours / 155.63 * 10000) / 100), source: 'calendario', hours, missing: vacation.missing };
  }
  return { value: profile.jornada ?? null, source: 'contrato' };
}

// Prenómina: salario base y pagas (art. 25) más los pluses, menos cotizaciones e IRPF.
export function prenomina(days, month, profile, overrides = {}) {
  const [y, m] = month.split('-').map(Number);
  const { tarifa, year, fallback } = tarifaFor(y, overrides);
  const part = profile.contract === 'parcial';
  // la jornada cambia cada mes: la anual es la del contrato, la nómina sigue las horas del mes
  const origin = jornadaFor(days, profile, month);
  const jornada = origin.value;
  const share = jornada === null ? NaN : jornada / 100;
  if (isNaN(share)) throw new Error('Pon tu porcentaje de jornada en Perfil.');
  const monthly = Math.round(cents(tarifa.base[profile.group][profile.level]) * share / 14);
  const baseDays = profile.baseDays?.[month] ?? 30;
  const salary = Math.round(monthly * baseDays / 30);
  const pagas = profile.pagas ?? 12;
  const devengos = [{ id: 'base', label: profile.contract === 'parcial' ? `Salario base (jornada ${fmtPct(jornada)} %)` : 'Salario base', amount: salary / 100 }];
  if (pagas === 12) devengos.push({ id: 'paga', label: 'Prorrata de pagas extra', amount: Math.round(salary / 6) / 100 });
  // heredado de otra empresa: a quien lo tiene absorbido se le restan 30 € fijos
  if (profile.fixed?.conductor) devengos.push({ id: 'conductor', label: 'Plus conductor', amount: -30 });
  devengos.push(...payslip(days, month, profile, overrides).lines);
  const gross = devengos.reduce((a, l) => a + cents(l.amount), 0);
  // con 14 pagas se cotiza la prorrata cada mes; la paga va en recibo aparte y solo lleva IRPF
  const base = gross + (pagas === 14 ? Math.round(monthly / 6) : 0);
  // la base por incapacidad temporal cotiza pero no paga IRPF; la nómina redondea cada base por separado
  const itBase = cents(profile.itBase?.[month] ?? 0);
  const line = (label, rate, on, id, it = 0) => ({ id, label, rate, amount: (Math.round(on * rate / 100) + Math.round(it * rate / 100)) / 100 });
  const deducciones = contributions(profile).map(([label, rate, id]) => line(label, rate, base, id, itBase));
  const irpf = irpfFor(profile, month);
  if (irpf) deducciones.push(line('IRPF', irpf, gross, 'irpf'));
  const deducted = deducciones.reduce((a, l) => a + cents(l.amount), 0);
  let extraPay = null;
  if (pagas === 14 && (m === 7 || m === 12)) {
    // cada mes del semestre aporta la sexta parte de su salario base, con la jornada de ese mes
    let sixths = 0;
    for (let k = m - 5; k <= m; k++) {
      const pct = part ? jornadaFor(days, profile, `${y}-${String(k).padStart(2, '0')}`).value ?? jornada : 100;
      sixths += Math.round(cents(tarifa.base[profile.group][profile.level]) * pct / 100 / 14);
    }
    const amount = Math.round(sixths / 6);
    const tax = Math.round(amount * (irpf ?? 0) / 100);
    extraPay = { label: m === 7 ? 'Paga extra de verano' : 'Paga extra de Navidad', gross: amount / 100, irpf: tax / 100, net: (amount - tax) / 100 };
  }
  return { jornada, origin, extraPay, irpf, devengos, deducciones, gross: gross / 100, base: (base + itBase) / 100, deducted: deducted / 100, net: (gross - deducted) / 100, pagas, year, fallback };
}

// Conceptos que pueden venir en la nómina aunque la app no los haya calculado este mes.
export const CONCEPTS = { supervision: 'Supervisión', jefatura: 'Agente jefe / jefatura', turnicidad: 'Turnicidad', multitask: 'Plus multi-tasking', ftp: 'Plus FTP', irregular: 'Jornada irregular',
  noche: 'Nocturnidad', festivo: 'Festivo', domingo: 'Domingo', madrugue: 'Madrugue', transporte: 'Transporte', manutencion: 'Manutención', fraccionada: 'Jornada fraccionada',
  extra: 'Horas extraordinarias', complementaria: 'Horas complementarias especiales', perentoria: 'Horas perentorias', perentoriaNoche: 'Horas perentorias nocturnas',
  productividad: 'Productividad', vacaciones: 'Variable de vacaciones', otros: 'Otros devengos' };

// Diferencia = nómina real menos cálculo de la app. Solo se comparan las casillas rellenadas.
export function comparePayslip(s, real = {}) {
  const row = (id, label, app) => ({ id, label, app, real: real[id] ?? null, diff: real[id] === undefined ? null : (cents(real[id]) - cents(app)) / 100 });
  const calculated = new Set(s.devengos.map(l => l.id));
  return {
    devengos: s.devengos.map(l => row(l.id, l.label.replace(/ \(.*\)$/, ''), l.amount)),
    missing: Object.entries(CONCEPTS).filter(([id]) => !calculated.has(id)).map(([id, label]) => row(id, label, 0)),
    deducciones: s.deducciones.map(l => row(l.id, l.label, l.amount)),
    net: row('liquido', 'Líquido a percibir', s.net),
  };
}

// Rotaciones con turnos de 8 h: días de trabajo, días libres y turnos de vacaciones (art. 38).
export const CYCLES = { '6x3': [6, 3, 21], '4x2': [4, 2, 21], '5x2': [5, 2, 22] };

// Exceso de jornada de un año siguiendo la rotación. pos: qué día del ciclo cae el 1 de enero (1 = primer turno).
export function rotationYear(year, cycle, pos, vacationShifts) {
  const [work, off] = CYCLES[cycle];
  const days = (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / 864e5;
  let shifts = 0;
  for (let i = 0; i < days; i++) if ((pos - 1 + i) % (work + off) < work) shifts++;
  const total = shifts * 8, vacation = vacationShifts * 8;
  return { shifts, total, vacation, net: total - vacation, excess: total - vacation - 1712 };
}

// Lee de enero en qué punto del ciclo empieza el año; sin turnos suficientes o con dudas, no lo adivina.
export function detectRotation(days, year, cycle) {
  const [work, off] = CYCLES[cycle];
  const january = new Map(days.filter(d => d.date.startsWith(`${year}-01-`)).map(d => [+d.date.slice(8), d]));
  if ([...january.values()].filter(d => d.segments?.length).length < 10) return null;
  const misses = [...Array(work + off)].map((_, p) => {
    let n = 0;
    for (let i = 0; i < 31; i++) {
      const d = january.get(i + 1);
      if (d?.type !== 'vacaciones' && ((p + i) % (work + off) < work) !== !!d?.segments?.length) n++;
    }
    return n;
  });
  const best = Math.min(...misses);
  return best <= 3 && misses.filter(n => n === best).length === 1 ? misses.indexOf(best) + 1 : null;
}
