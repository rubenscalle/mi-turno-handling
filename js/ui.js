import { monthSummary, validateDay, annualHours, yearMinutes, vacationPay, vacationMinutes, rotationYear, detectRotation, CYCLES, NEXT_MONTH, prenomina, comparePayslip, yearSummary, turnicidadAllowed } from './calc.js';
import { readPayslip, inspectPayslip } from './payslip-pdf.js';
import { savePayslip, updatePayslip, removePayslip, getPayslip, listPayslips } from './payslips.js';
import { drawPdf } from './payslip-view.js';
import { createStore } from './store.js';
import { search, marks } from './search.js';
import { rotate, markRange } from './rotation.js';
import { readRoster, importDays } from './roster-pdf.js';
import { tarifaFor } from './tarifas.js';
import { withHolidays, holidayName, holidaysOf, REGIONS, MALAGA, AIRPORTS, airportOf } from './holidays.js';

const store = createStore(localStorage);
let state = store.load();
const now = new Date();
const today = now.toLocaleDateString('sv-SE');
let month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const euro = n => n.toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });
const num = n => n.toLocaleString('es-ES', { maximumFractionDigits: 2 });
const plural = (unit, qty) => unit === 'h' || qty === 1 ? unit : unit === 'mes' ? 'meses' : unit + 's';
const allDays = () => Object.values(state.days).map(d => withHolidays(d, state.profile));
// solo los horarios apuntados: las horas extra y perentorias van aparte, en sus líneas
// en el total del mes entran las vacaciones: 8 h por día a tiempo completo y las apuntadas a tiempo parcial (no en el cómputo anual)
const worked = s => {
  const vac = vacationMinutes(Object.values(state.days), state.profile, month).minutes / 60;
  // las de baja IT se enseñan aparte: no entran en el total del mes
  const sick = yearMinutes(Object.values(state.days).filter(d => d.tag === 'baja'), month, '9999') / 60;
  // los permisos no generan pluses, pero sus horas suman
  const leave = leaveMinutes() / 60;
  const notes = [leave && `${num(leave)} h de permiso`, vac && `${vac} h de vacaciones`, sick && `aparte, ${num(sick)} h de baja IT`].filter(Boolean).join('; ');
  const count = s.workedDays + Object.values(state.days).filter(d => d.date.startsWith(month) && d.tag === 'permiso' && d.segments.length).length;
  return `${num(s.workedMin / 60 + leave + vac)} h · ${count} ${count === 1 ? 'día' : 'días'}${notes ? ` (${notes})` : ''}`;
};
// marcados como libres más los huecos, si el mes ya tiene turnos
const freeDays = () => {
  const mine = Object.values(state.days).filter(d => d.date.startsWith(month));
  const [y, m] = month.split('-').map(Number);
  return countOff('libre') + (mine.some(d => d.segments.length) ? new Date(Date.UTC(y, m, 0)).getUTCDate() - mine.length : 0);
};
const leaveMinutes = () => yearMinutes(Object.values(state.days).filter(d => d.tag === 'permiso'), month, '9999');
const monthTotal = () => (monthHours().workedMin + leaveMinutes() + vacationMinutes(Object.values(state.days), state.profile, month).minutes) / 60;
const monthHours = () => monthSummary(allDays(), month, { ...state.profile, fixed: {} }, state.overrides);
const OFF = { libre: 'Libre', vacaciones: 'Vacac.' };
const TAGS = { falta: 'Falta no justificada', baja: 'Baja IT', accidente: 'Baja accidente laboral', tarde: 'Llegada tarde', permiso: 'Permiso retribuido / paternidad / maternidad',
  sindical: 'Crédito sindical', suspension: 'Fin de contrato / suspensión', cambio: 'Cambio de turno / libre por cómputo', arco: 'Arco ad hoc', formacion: 'Formación', curso: 'Permiso completo o parcial (con pluses)' };
// en la casilla, la marca se lee además de verse por el color
const SHORT = { falta: 'FAL', baja: 'IT', accidente: 'ACC', tarde: 'TAR', permiso: 'PR', sindical: 'SIN', suspension: 'SUS', cambio: 'CAM', arco: 'ARC', formacion: 'FOR', curso: 'PER' };
const countOff = type => Object.values(state.days).filter(d => d.date.startsWith(month) && d.type === type).length;
const monthName = m => new Date(m + '-15T12:00:00').toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
const shift = (m, d) => { const [y, mm] = m.split('-').map(Number); const t = new Date(Date.UTC(y, mm - 1 + d, 1)); return t.toISOString().slice(0, 7); };
const persist = () => store.save(state);

const monthBar = () => `<div class="bar"><button data-m="-1" aria-label="Mes anterior">‹</button><h2>${monthName(month)}</h2><button data-m="1" aria-label="Mes siguiente">›</button></div>`;

// todo lo que hay en el calendario de enero a diciembre, incluidos los turnos que aún no han llegado
function yearForecast(year, previous, target) {
  const mine = Object.values(state.days).filter(d => d.date.startsWith(year));
  const total = Math.round((yearMinutes(mine, year, `${year}-12-31`) / 60 + previous) * 100) / 100;
  const vacations = mine.filter(d => d.type === 'vacaciones').length;
  const empty = 12 - new Set(mine.map(d => d.date.slice(5, 7))).size;
  const extra = target === null ? null : Math.round((total - target) * 100) / 100;
  const shifts = mine.filter(d => d.segments.length);
  const length = shifts.length ? yearMinutes(shifts, year, `${year}-12-31`) / 60 / shifts.length : 8;
  return `<hr><div class="row"><span>Programadas en todo ${year}</span><b>${num(total)} h</b></div>
    <div class="row"><span>Días de vacaciones puestos</span><b>${vacations}</b></div>
    ${extra === null ? '' : extra > 0 ? `<p>Sobran <b>${num(extra)} h</b> sobre ${num(target)} h: unos <b>${num(Math.round(extra / length * 10) / 10)} días</b> de ${num(Math.round(length * 100) / 100)} h.</p>` : `<p>Faltan <b>${num(-extra)} h</b> para las ${num(target)} h.</p>`}
    ${empty ? `<div class="warn">Hay ${empty} ${empty === 1 ? 'mes' : 'meses'} sin nada apuntado: la previsión está incompleta.</div>` : ''}
    <small>Al marcar vacaciones sobre un turno, sus horas dejan de contar. Pon las vacaciones antes de fiarte del resultado.</small>`;
}

// para indefinidos a tiempo completo: las horas del año salen de la rotación, sin necesidad de tener el calendario cargado
function cycleCard(year) {
  const saved = state.profile.cycle?.[year] ?? {};
  const rot = saved.rot ?? '6x3';
  const [work, off, vacDefault] = CYCLES[rot];
  const vac = state.profile.vacationShifts ?? vacDefault;
  const opt = (v, l, current) => `<option value="${v}" ${String(v) === String(current) ? 'selected' : ''}>${l}</option>`;
  const positions = [...Array(work + off)].map((_, i) => [i + 1, i < work ? `${i + 1}º día de trabajo` : `${i - work + 1}º día libre`]);
  const found = detectRotation(Object.values(state.days), year, rot);
  const pos = saved.pos ?? found;
  const r = pos ? rotationYear(+year, rot, pos, vac) : null;
  const row = (label, value) => `<div class="row"><span>${label}</span><b>${value}</b></div>`;
  return `<b>Estimación de todo ${year}</b>
    <label>Rotación<select data-cycle="rot">${Object.keys(CYCLES).map(k => opt(k, k, rot)).join('')}</select></label>
    <label>El 1 de enero es mi…<select data-cycle="pos"><option value="">Elige…</option>${positions.map(([v, l]) => opt(v, l, pos)).join('')}</select></label>
    ${!saved.pos && found ? '<small>Leído de tu enero. Cámbialo si no es así.</small>' : ''}
    ${r ? row(`${r.shifts} turnos × 8 h`, `${num(r.total)} h`) + row(`Vacaciones (${vac} turnos × 8 h, se cambian en Perfil)`, `− ${num(r.vacation)} h`) + row('Te quedan', `${num(r.net)} h`) + row('Jornada del convenio', '− 1712 h') +
      `<div class="row sum"><b>${r.excess >= 0 ? 'Exceso de jornada' : 'Te faltan'}</b><span class="total">${num(Math.abs(r.excess))} h</span></div>${r.excess > 0 ? row('Equivale en turnos de 8 h', num(r.excess / 8)) : ''}` : '<p class="mut">Elige en qué día de tu rotación cae el 1 de enero.</p>'}
    <small>Cuenta la rotación completa de enero a diciembre. No tiene en cuenta festivos, cambios de turno, bajas ni permisos.</small>`;
}

function yearCard() {
  const year = month.slice(0, 4);
  const previous = state.profile.previousHours?.[year] ?? 0;
  const done = Math.round((yearMinutes(Object.values(state.days), year, today) / 60 + previous) * 100) / 100;
  const target = annualHours(state.profile);
  const left = target === null ? null : Math.round((target - done) * 100) / 100;
  const rest = left === null ? 'Pon tu porcentaje de jornada en Perfil para saber cuántas faltan.'
    : left > 0 ? `Te faltan <b>${num(left)} h</b> de ${num(target)} h.` : `Has cumplido las ${num(target)} h${left < 0 ? ` y llevas ${num(-left)} h de más` : ''}.`;
  const eligible = state.profile.contract === 'completo' && !state.profile.temporal;
  return `<div>${eligible ? `${cycleCard(year)}<hr>` : ''}<div class="row"><span>Llevas en ${year}</span><b>${num(done)} h</b></div><p>${rest}</p><small>Turnos apuntados hasta hoy${previous ? ` más ${num(previous)} h previas` : ''}, sin horas extra aparte. Las bajas y los permisos suman; las faltas y suspensiones, no. Las vacaciones no suman: la jornada anual ya las descuenta.</small>${eligible ? '' : `${yearForecast(year, previous, target)}<div class="warn">Para estimar el año entero y el exceso de jornada, elige en Perfil «Fijo a tiempo completo». Ahora tienes «${KINDS.find(([k]) => k === kindOf(state.profile))[1]}».</div>`}</div>`;
}

// la fecha de la última copia va en su propia clave: no forma parte de los datos
const BACKUP = 'miturno-backup';
const native = window.Capacitor?.isNativePlatform();
// en la app de Android un enlace de descarga no hace nada: se escribe el archivo y se abre «Compartir»
async function backupNow() {
  if (native) {
    const { Filesystem, Share } = window.Capacitor.Plugins;
    try {
      const { uri } = await Filesystem.writeFile({ path: 'mi-turno-copia.json', data: store.exportText(), directory: 'CACHE', encoding: 'utf8' });
      await Share.share({ files: [uri] });
    } catch (err) { // si falla o se cancela no cuenta como copia; el fallo se avisa
      return /cancel/i.test(err?.message) ? '' : 'No se ha podido guardar la copia: ' + (err?.message ?? err);
    }
  } else {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([store.exportText()], { type: 'application/json' }));
    a.download = 'mi-turno-copia.json'; a.click(); URL.revokeObjectURL(a.href);
  }
  localStorage.setItem(BACKUP, today);
}
function backupCard() {
  if (!Object.keys(state.days).length) return '';
  const last = localStorage.getItem(BACKUP);
  if (last && (new Date(today) - new Date(last)) / 864e5 <= 30) return '';
  return `<div class="warn">${last ? 'Hace más de 30 días de tu última copia de seguridad.' : 'Aún no has guardado ninguna copia de seguridad.'} Tus datos solo están en este móvil.<button class="wide" data-backup>Guardar copia ahora</button></div>`;
}
let notice = '';
// los desplegables que se han abierto siguen así al cambiar de mes
const opened = new Set();

// colores propios por horario; las marcas (baja, falta...) conservan el suyo porque significan algo
const DEFAULTS = { manana: '#c9474a', dia: '#a65a0c', tarde: '#25748d', libre: '#2f7a45', vacaciones: '#8a7400' };
const textOn = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); return r * 299 + g * 587 + b * 114 > 150000 ? '#000' : '#fff'; };
// el color se guarda por horario (o por libre y vacaciones): vale para todos los días iguales
const colourKey = (start, end) => `${start}-${end}`;
const defaultColour = k => DEFAULTS[k] ?? DEFAULTS[k < '09:00' ? 'manana' : k < '13:00' ? 'dia' : 'tarde'];
function setColour(keys, value) {
  if (value === null) return;
  const colours = (state.profile.colors ??= {});
  for (const k of keys) if (value) colours[k] = value; else delete colours[k];
}

const fold = (id, title, body) => `<details class="card" data-fold="${id}" ${opened.has(id) ? 'open' : ''}><summary>${title}</summary>${body}</details>`;
const keepOpen = () => { for (const d of document.querySelectorAll('details[data-fold]')) d.ontoggle = () => d.open ? opened.add(d.dataset.fold) : opened.delete(d.dataset.fold); };
// debajo del calendario quedan el total del mes, la carga de turnos y la leyenda; las horas del año van en Resumen y el color se elige al tocar un día
const monthFold = () => fold('mes', head('mes', 'Total de horas', 'del mes', `${num(monthTotal())} h`), `<div class="row"><span>Horas del mes</span><b>${worked(monthHours())}</b></div><div class="row"><span>Días libres</span><b>${freeDays()}</b></div><div class="row"><span>Vacaciones</span><b>${countOff('vacaciones')}</b></div>`);
const loadFold = () => fold('cargar', head('cargar', 'Cargar turnos', 'desde el cuadrante en PDF'), '<button class="main wide" data-imp>Importar cuadrante (PDF)</button>');
const legendFold = () => fold('leyenda', head('leyenda', 'Leyenda', 'qué significa cada color'), `<p class="legend">${Object.entries({ manana: 'Entrada antes de las 9', dia: 'Entrada de 9 a 13', 'tarde-turno': 'Entrada desde las 13', libre: 'Libre', ...TAGS, vacaciones: 'Vacaciones' }).map(([k, l]) => `<span class="${k}">${SHORT[k] ? `${SHORT[k]} · ` : ''}${l}</span>`).join('')}</p><p class="mut">Toca un día para apuntar tu turno. Número en rojo: festivo (elige el sitio en Perfil).</p>`);
// una línea con el próximo turno y las horas del mes
function glance() {
  const next = Object.values(state.days).filter(d => d.date >= today && d.segments.length).sort((a, b) => a.date.localeCompare(b.date))[0];
  const when = !next ? '' : next.date === today ? 'Hoy' : new Date(next.date + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' });
  return `<div class="glance"><span>${next ? `${when} · <b>${next.segments.map(s => `${s.start} a ${s.end}`).join(', ')}</b>` : 'Sin próximos turnos'}</span></div>`;
}
function renderCal() {
  const [y, m] = month.split('-').map(Number);
  const first = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const planned = Object.values(state.days).some(d => d.date.startsWith(month) && d.segments.length);
  let cells = ['L', 'M', 'X', 'J', 'V', 'S', 'D'].map(d => `<span>${d}</span>`).join('') + '<span></span>'.repeat(first);
  for (let i = 1; i <= count; i++) {
    const date = `${month}-${String(i).padStart(2, '0')}`;
    const day = state.days[date];
    const { holiday } = withHolidays(day ?? { date }, state.profile);
    // una etiqueta por tramo: entrada arriba y salida abajo, con color según la franja; la marca manda sobre la franja
    const pill = (kind, top, bottom = '', colour) => `<span class="pill ${kind}"${colour ? ` style="--c:${colour};--t:${textOn(colour)}"` : ''}><i>${top}</i><i>${bottom}</i></span>`;
    const band = start => start < '09:00' ? 'manana' : start < '13:00' ? 'dia' : 'tarde-turno';
    const hour = t => t.replace(/^0/, '');
    const content = day?.type ? pill(day.type, OFF[day.type], day.vacMin ? `${num(day.vacMin / 60)} h` : '', state.profile.colors?.[day.type])
      : !day && planned ? pill('libre', OFF.libre, '', state.profile.colors?.libre)
      : (day?.segments ?? []).map(s => pill(day.tag ?? band(s.start), hour(s.start), hour(s.end), day.tag ? undefined : state.profile.colors?.[`${s.start}-${s.end}`])).join('') + (day?.tag && day.segments.length ? `<small class="mark">${SHORT[day.tag]}</small>` : '');
    cells += `<button data-date="${date}" class="${holiday ? 'fest' : ''} ${date === today ? 'today' : ''}"><b>${i}</b>${content}</button>`;
  }
  $('#tab-cal').innerHTML = monthBar() + backupCard() + (notice ? `<div class="warn">${esc(notice)}</div>` : '') + glance() + `<div class="card grid">${cells}</div>` + monthFold() + loadFold() + legendFold();
  keepOpen();
  notice = '';
}

function openImport() {
  const dlg = $('#editor');
  dlg.innerHTML = `<form><h2>Importar cuadrante</h2>
    <p class="mut">El PDF se lee en este móvil y no se envía a ningún sitio.</p>
    <label>PDF del cuadrante<input type="file" name="file" accept="application/pdf,.pdf" required></label>
    <label>Tus apellidos (o nombre), como salen en el cuadrante<input name="who" required value="${esc(state.profile.alias ?? '')}"></label>
    <label>Año<input type="number" name="year" min="2020" max="2100" required value="${month.slice(0, 4)}"></label>
    <div class="warn" hidden></div>
    <button class="main wide">Leer PDF</button>
    <div id="preview"></div>
    <div class="bar"><button type="button" data-a="close">Cerrar</button></div></form>`;
  const form = dlg.querySelector('form');
  const warn = text => { const w = dlg.querySelector('.warn'); w.textContent = text; w.hidden = !text; };
  let found, target;
  const show = (i, overwrite = false) => {
    const match = found.matches[i];
    const r = importDays(state.days, target, match.days, overwrite);
    const list = Object.values(r.set);
    const shifts = list.filter(d => !d.type);
    const vacations = list.filter(d => d.type === 'vacaciones').length;
    const free = list.filter(d => d.type === 'libre').length;
    const hours = Math.round(yearMinutes(shifts, target.slice(0, 4), '9999') / 60 * 100) / 100;
    const marks = Object.entries(TAGS).map(([k, l]) => [l, shifts.filter(d => d.tag === k).length]).filter(([, n]) => n);
    // el total impreso cuenta todas las casillas con horario, también las de vacaciones
    const printed = Math.round(yearMinutes(match.days.filter(d => d.start).map(d => ({ date: `${target}-01`, segments: [d] })), target.slice(0, 4), '9999') / 60 * 100) / 100;
    const unknown = match.days.filter(d => d.mark === '?' && d.start).map(d => d.day);
    $('#preview').innerHTML = `${found.matches.length > 1 ? `<label>¿Quién eres?<select id="who">${found.matches.map((m, k) => `<option value="${k}" ${k === i ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>` : `<p><b>${esc(match.name)}</b></p>`}
      <p>${monthName(target)}: <b>${shifts.length} turnos</b> (${num(hours)} h), ${vacations} de vacaciones y ${free} libres.</p>
      ${match.total !== null && Math.abs(match.total - printed) > 0.01 ? `<div class="warn">El PDF dice ${num(match.total)} h en tu fila y he leído ${num(printed)} h: revísalo.</div>` : ''}
      ${marks.map(([l, n]) => `<div class="row"><span>${esc(l)}</span><span>${n}</span></div>`).join('')}
      ${unknown.length ? `<div class="warn">Color no reconocido los días ${unknown.join(', ')}: se cargan como turno normal, márcalos a mano.</div>` : ''}
      ${r.replaced || r.remove.length ? `<div class="warn">Se sustituyen ${r.replaced} días que ya tenías${r.remove.length ? ` y se quitan ${r.remove.length} de una importación anterior` : ''}.</div>` : ''}
      ${r.kept.length || overwrite ? `<div class="warn">${overwrite ? 'Se sustituirá también lo que cambiaste a mano.' : `Cambiaste a mano los días ${r.kept.join(', ')} y el PDF trae otra cosa: se respeta lo tuyo. Si la empresa te ha cambiado el turno, márcalo abajo.`}</div>
      <label><input type="checkbox" id="overwrite" ${overwrite ? 'checked' : ''}> Sustituir mis cambios por los del PDF</label>` : ''}
      <button type="button" class="main wide" data-a="load">Cargar en mi calendario</button>`;
    const force = $('#overwrite');
    if (force) force.onchange = e => { e.stopPropagation(); show(i, force.checked); };
    const pick = $('#who');
    if (pick) pick.onchange = e => { e.stopPropagation(); show(+pick.value, overwrite); };
    dlg.onclick = e => {
      const a = e.target.dataset?.a;
      if (a === 'close') dlg.close();
      if (a !== 'load') return;
      for (const d of r.remove) delete state.days[d];
      Object.assign(state.days, r.set);
      persist(); dlg.close(); month = target;
      notice = `Cuadrante cargado: ${shifts.length} turnos.`;
      renderCal();
    };
  };
  dlg.onclick = e => { if (e.target.dataset?.a === 'close') dlg.close(); };
  form.onsubmit = async e => {
    e.preventDefault();
    const button = form.querySelector('.main');
    button.disabled = true; button.textContent = 'Leyendo…';
    $('#preview').innerHTML = ''; warn('');
    try {
      const who = form.elements.who.value.trim();
      found = await readRoster(new Uint8Array(await form.elements.file.files[0].arrayBuffer()), who);
      if (!found.matches.length) warn('No encuentro ese nombre con turnos en este PDF.');
      else {
        state.profile.alias = who; persist();
        target = `${form.elements.year.value}-${String(found.month).padStart(2, '0')}`;
        show(0);
      }
    } catch (err) {
      warn(`No he podido leer el PDF. ${err.message}`);
    }
    button.disabled = false; button.textContent = 'Leer PDF';
  };
  dlg.showModal();
}

function openRotation(from) {
  const dlg = $('#editor');
  const block = (i, title, from, to) => `<div class="pair"><label>${title}: días<input type="number" name="n${i}" min="0" max="30" value="3"></label>${from ? `<label>entrada<input type="time" name="s${i}" value="${from}"></label><label>salida<input type="time" name="e${i}" value="${to}"></label>` : ''}</div>`;
  dlg.innerHTML = `<form><h2>Rotación</h2>
    <p class="mut">Se repite en este orden: mañanas, tardes y libres. No cambia los días que hayas apuntado tú.</p>
    <label>Primer día de mañana<input type="date" name="start" required value="${from}"></label>
    <label>Rellenar hasta<input type="date" name="until" required value="${from.slice(0, 4)}-12-31"></label>
    ${block(0, 'Mañanas', '05:00', '13:00')}${block(1, 'Tardes', '15:00', '23:00')}${block(2, 'Libres')}
    <div class="warn" hidden></div>
    <button class="main wide">Rellenar</button>
    <div class="bar"><button type="button" data-a="unrot">Quitar rotación entre esas fechas</button><button type="button" data-a="close">Cerrar</button></div></form>`;
  const form = dlg.querySelector('form');
  const v = n => form.elements[n].value;
  const done = () => { persist(); dlg.close(); month = v('start').slice(0, 7); renderCal(); };
  form.onsubmit = e => {
    e.preventDefault();
    const blocks = [0, 1, 2].map(i => ({ count: +v('n' + i), segments: i < 2 ? [{ start: v('s' + i), end: v('e' + i) }] : [] }));
    const error = blocks.filter(b => b.count && b.segments.length).map(b => validateDay({ date: v('start'), segments: b.segments })).find(Boolean)
      ?? (v('until') < v('start') ? 'La fecha final es anterior a la inicial.' : null);
    if (error) { const w = dlg.querySelector('.warn'); w.textContent = error; w.hidden = false; return; }
    Object.assign(state.days, rotate(state.days, { start: v('start'), until: v('until'), blocks }));
    done();
  };
  dlg.onclick = e => {
    const a = e.target.dataset?.a;
    if (a === 'close') dlg.close();
    if (a === 'unrot') {
      for (const [d, day] of Object.entries(state.days)) if (day.rot && d >= v('start') && d <= v('until')) delete state.days[d];
      done();
    }
  };
  dlg.showModal();
  dlg.scrollTop = 0;
}

const row = (label, value) => `<div class="row"><span>${label}</span><b>${value}</b></div>`;
function payslipDetail(s) {
  const money = (label, amount) => row(label, euro(amount));
  return `<small>Devengos</small>
    ${s.devengos.map(l => money(`${esc(l.label)}${l.qty && l.unit !== 'mes' ? ` <small>(${num(l.qty)} ${plural(l.unit, l.qty)})</small>` : ''}`, l.amount)).join('')}
    <div class="row sum"><b>Total devengado</b><b>${euro(s.gross)}</b></div>
    <small>Deducciones</small>
    ${s.deducciones.map(l => money(`${l.label} <small>(${num(l.rate)} %)</small>`, l.amount)).join('')}
    <div class="row sum"><b>Total a deducir</b><b>${euro(s.deducted)}</b></div>
    ${s.extraPay ? `<b>${s.extraPay.label}</b><small> (recibo aparte)</small>${money('Bruto', s.extraPay.gross)}${s.irpf ? money(`IRPF <small>(${num(s.irpf)} %)</small>`, s.extraPay.irpf) : ''}${money('Líquido', s.extraPay.net)}` : ''}
    <p class="mut">${s.pagas} pagas. Base de cotización: ${euro(s.base)}. Pluses y turnicidad de ${monthName(shift(month, -1))}; fijos de ${monthName(month)}. No calcula bajas, anticipos ni atrasos. Orientativo.</p>`;
}
// la productividad se genera en marzo, junio, septiembre y diciembre; se elige ahí o en la nómina en la que se cobra
function prodField(generated) {
  const quarter = { '03': 1, '06': 2, '09': 3, '12': 4 }[generated.slice(5)];
  if (!quarter) return '';
  const current = state.profile.productivity?.[generated] ?? 70;
  return `<label>Productividad del ${quarter}º trimestre (art. 26.14)<select id="prod" data-month="${generated}">${[[100, 'Completa (100 %)'], [70, 'Solo objetivos personales (70 %)'], [30, 'Solo objetivos del aeropuerto (30 %)'], [0, 'No la cobro']].map(([v, l]) => `<option value="${v}" ${current === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
}
function settingsFields(s) {
  return `${s && state.profile.contract === 'parcial' ? `<label>Jornada de ${monthName(month)} (%, la de tu nómina)<input id="jornadames" type="number" inputmode="decimal" min="1" max="100" step="0.01" value="${s.jornada}"></label>
    <small>${s.origin.source === 'calendario' ? `Calculada con ${num(s.origin.hours)} h del calendario sobre 155,63.` : s.origin.source === 'mano' ? 'Escrita a mano. Borra la casilla para volver al cálculo.' : 'No hay turnos este mes: se usa la del contrato.'}</small>
    ${s.origin.missing ? `<div class="warn">Hay ${s.origin.missing} días de vacaciones sin horas: tócalos en el calendario y ponlas.</div>` : ''}` : ''}
    <label>Días de salario base en la nómina (30 si es completo)<input id="base" type="number" inputmode="numeric" min="0" max="30" step="1" value="${state.profile.baseDays?.[month] ?? 30}"></label>
    <label>Base por incapacidad temporal (solo con baja)<input id="itbase" type="number" inputmode="decimal" min="0" step="0.01" value="${state.profile.itBase?.[month] ?? ''}"></label>`;
}

// lo que no se ha podido emparejar en la última lectura; no se guarda
let unread = {};
function compareBody() {
  const picker = '<p class="mut">Para comparar, sube la nómina en «Mis nóminas» y pulsa «Comparar» en la que quieras.</p>';
  const real = state.profile.real?.[month];
  if (!real) return picker;
  let c;
  try { c = comparePayslip(prenomina(allDays(), month, state.profile, state.overrides), real); } catch { return picker; }
  // un concepto que no viene en la nómina cuenta como 0
  const all = [...c.devengos, ...c.missing.filter(r => r.real !== null), ...c.deducciones, c.net].map(r => ({ ...r, diff: (Math.round((r.real ?? 0) * 100) - Math.round(r.app * 100)) / 100 }));
  const wrong = all.filter(r => r.diff);
  const extra = unread[month] ?? [];
  return `${picker}<p><b>${wrong.length ? `No cuadran ${wrong.length} de ${all.length}` : `Cuadran los ${all.length} importes`}</b></p>
    ${wrong.map(r => `<div class="row sum"><span>${esc(r.id === 'liquido' ? 'Líquido a percibir' : r.label)}<br><small>app ${euro(r.app)} · nómina ${euro(r.real ?? 0)}</small></span><b>${r.diff > 0 ? '+' : ''}${euro(r.diff)}</b></div>`).join('')}
    ${extra.length ? `<div class="warn">Conceptos de la nómina que la app no conoce: ${extra.map(x => `${esc(x.label)} (${euro(x.amount)})`).join(', ')}.</div>` : ''}
    <button type="button" class="wide" data-clear>Borrar la comparación</button>`;
}
const monthTitle = m => { const t = new Date(m + '-15T12:00:00').toLocaleDateString('es-ES', { month: 'long' }); return t[0].toUpperCase() + t.slice(1); };
async function paintPayslips() {
  const list = await listPayslips().catch(() => null);
  const box = $('#nominas');
  if (!box) return;
  const count = $('[data-dato=nominas]');
  if (count) count.textContent = list?.length || '';
  if (!list) { box.innerHTML = '<div class="warn">Este navegador no deja guardar archivos (por ejemplo, en modo privado).</div>'; return; }
  if (!list.length) { box.innerHTML = '<p class="mut">Aún no hay ninguna. Se quedan solo en este móvil.</p>'; return; }
  const item = n => {
    // lo guardado antes de tener fecha y tipo se trata como nómina
    const kind = n.kind ?? (n.month ? 'nomina' : '');
    const day = n.date ? new Date(n.date + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'long' }) : n.month ? monthTitle(n.month) : 'Sin fecha';
    const label = { paga: 'Paga extra', vacaciones: 'Vacaciones', otro: 'Otro recibo' }[kind];
    // en la nómina manda el mes que se cobra: se paga a primeros del siguiente y el día de pago despista
    const nomina = kind === 'nomina' && n.month;
    const head = nomina ? monthTitle(n.month) : `${label ? `${label} · ` : ''}${day}`;
    const sub = nomina && n.date ? `Pagada el ${day} · ${n.name}` : n.name;
    return `<div class="nomina"><button type="button" data-slip="${esc(n.id)}">${head}<small>${esc(sub)}</small></button>${kind === 'nomina' ? `<button type="button" data-compare="${esc(n.id)}">Comparar</button>` : ''}<button type="button" data-unslip="${esc(n.id)}" aria-label="Borrar ${esc(n.name)}">✕</button></div>` +
      (n.month ? '' : `<label class="fecha">Ponle la fecha<input type="date" data-fecha="${esc(n.id)}"></label>`);
  };
  // por año y mes, lo más reciente arriba; lo que no se ha podido leer, al final
  const years = [...new Set(list.map(n => n.month.slice(0, 4)).filter(Boolean)), ...(list.some(n => !n.month) ? [''] : [])];
  box.innerHTML = years.map(y => `<h3>${y || 'Sin fecha'}</h3>` + list.filter(n => n.month.slice(0, 4) === y).map(item).join('')).join('') +
    '<p class="mut">Se guardan solo en este móvil y no van en la copia de seguridad. Conserva el original.</p>';
}
async function addPayslips(files) {
  let saved = 0, unreadable = 0, failed = 0;
  for (const [i, file] of files.entries()) {
    $('#subidas').textContent = `Leyendo ${i + 1} de ${files.length}…`;
    // lo que no se entiende (un escaneo) se guarda igual, para ponerle la fecha a mano
    const info = await file.arrayBuffer().then(inspectPayslip).catch(() => ({ month: '', date: '', kind: '' }));
    try { await savePayslip(info, file); saved++; if (!info.month) unreadable++; }
    catch { failed++; }
  }
  await paintPayslips();
  const box = $('#subidas');
  if (box) box.textContent = `Guardadas: ${saved}.${unreadable ? ` Sin fecha: ${unreadable}.` : ''}${failed ? ` No se han podido guardar: ${failed}.` : ''}`;
}
async function openPayslip(id) {
  const n = await getPayslip(id);
  if (!n) return;
  const dlg = $('#viewer');
  const url = URL.createObjectURL(n.file);
  dlg.innerHTML = `<h2>${monthTitle(n.month)} ${n.month.slice(0, 4)}</h2><div class="pages"></div>
    <a class="wide" href="${url}" download="${esc(n.name)}">Guardar el PDF</a><button type="button" class="main wide" data-close>Cerrar</button>`;
  dlg.onclose = () => { URL.revokeObjectURL(url); dlg.innerHTML = ''; };
  dlg.querySelector('[data-close]').onclick = () => dlg.close();
  dlg.showModal();
  const pages = dlg.querySelector('.pages');
  try { await drawPdf(await n.file.arrayBuffer(), pages, pages.clientWidth); }
  catch { pages.innerHTML = '<div class="warn">No se ha podido mostrar. Usa «Guardar el PDF».</div>'; }
}
$('#tab-res').addEventListener('change', async e => {
  const { fecha } = e.target.dataset, date = e.target.value;
  if (!fecha || !date) return;
  const n = await getPayslip(fecha);
  if (n) { await updatePayslip({ ...n, date, month: date.slice(0, 7), kind: 'otro' }); paintPayslips(); }
});
$('#tab-res').addEventListener('click', async e => {
  const slip = e.target.closest('[data-slip]'), gone = e.target.closest('[data-unslip]'), compare = e.target.closest('[data-compare]');
  if (slip) return openPayslip(slip.dataset.slip);
  if (compare) {
    const n = await getPayslip(compare.dataset.compare);
    if (n) { await loadPayslip(n.file); $('[data-fold=comparar]').scrollIntoView(); }
    return;
  }
  if (gone && confirm('¿Borrar esta nómina de la app?')) { await removePayslip(gone.dataset.unslip); paintPayslips(); }
});

async function loadPayslip(file) {
  try {
    const found = await readPayslip(await file.arrayBuffer());
    month = found.month;
    (state.profile.real ??= {})[month] = found.amounts;
    unread[month] = found.unknown;
    if (found.irpfRate !== null) (state.profile.irpfMonth ??= {})[month] = found.irpfRate;
    persist(); opened.add('comparar'); renderRes();
  } catch (err) {
    opened.add('comparar'); renderRes();
    $('[data-fold=comparar]').insertAdjacentHTML('beforeend', `<div class="warn">${esc(err.message)}</div>`);
  }
}

function yearSummaryCard() {
  const year = month.slice(0, 4);
  const s = yearSummary(allDays(), year, state.profile, state.overrides);
  if (!s.months.length) return '';
  const short = m => new Date(m + '-15T12:00:00').toLocaleDateString('es-ES', { month: 'long' });
  return `<details class="card"><summary>Resumen del año ${year}</summary>
    ${s.months.map(m => `<div class="row"><span>${short(m.month)}</span><span>${num(m.workedMin / 60)} h · <b>${euro(m.total)}</b></span></div>`).join('')}
    <div class="row"><b>Total</b><b>${num(s.workedMin / 60)} h · ${euro(s.total)}</b></div>
    <p class="mut">Horas de turnos trabajados (sin bajas ni permisos, con los ya apuntados a futuro) y pluses generados cada mes.</p>
    ${Object.entries(s.tags).map(([k, t]) => `<div class="row"><span>${esc(TAGS[k] ?? k)}</span><span>${t.days} ${t.days === 1 ? 'día' : 'días'} · ${num(t.min / 60)} h</span></div>`).join('')}
    <div class="row"><span>Turnos marcados como vacaciones</span><span>${s.vacationMarked}</span></div>
    ${s.tags.sindical ? '<p class="mut">Las horas de cada marca son las del turno entero marcado.</p>' : ''}</details>`;
}

// lo generado en el mes, separado según en qué nómina se cobra
function generated(lines) {
  const name = m => new Date(m + '-15T12:00:00').toLocaleDateString('es-ES', { month: 'long' });
  return [[shift(month, 1), lines.filter(l => NEXT_MONTH.includes(l.id))], [month, lines.filter(l => !NEXT_MONTH.includes(l.id))]]
    .filter(([, list]) => list.length)
    .map(([paid, list]) => `<p class="mut">Generado en ${name(month)}, se cobra en ${name(paid)}</p>` +
      list.map(l => row(`${esc(l.label)} <small>${num(l.qty)} ${plural(l.unit, l.qty)}</small>`, euro(l.amount)) + (l.note ? `<div class="warn">${esc(l.note)}</div>` : '')).join('') +
      `<div class="row sum"><b>Total bruto</b><b>${euro(list.reduce((a, l) => a + Math.round(l.amount * 100), 0) / 100)}</b></div>`)
    .join('');
}

// cabecera de cada caja: icono, título, aclaración y el dato que importa sin abrirla
const ICONS = {
  nomina: 'M5 3h14v18l-2.5-1.5L14 21l-2-1.5L10 21l-2.5-1.5L5 21zM8.5 8h7M8.5 12h7',
  pluses: 'M12 5v14M5 12h14M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z',
  ajustes: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5v5M8 14.5v5',
  nominas: 'M3 6h6l2 2h10v11H3z',
  comparar: 'M4 8h14l-3-3M20 16H6l3 3',
  anio: 'M4 5h16v15H4zM4 10h16M8 3v4M16 3v4',
  mes: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM12 7v5l3 2',
  cargar: 'M12 15V4M8 8l4-4 4 4M5 14v6h14v-6',
  leyenda: 'M4 5h7l9 9-6 6-9-9zM8 9h.01',
  puesto: 'M12 4a4 4 0 1 0 0 8a4 4 0 0 0 0-8zM4 21c0-4 4-6 8-6s8 2 8 6',
  fest: 'M6 21V4h12l-3 4 3 4H6',
  importes: 'M18 6a7 7 0 1 0 0 12M4 10h10M4 14h9',
  compartir: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h3v3h-3zM20 17v3h-3',
  tema: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM12 3v18',
  copia: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6zM9 12l2 2 4-4',
};
const head = (id, title, sub = '', value = '') =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[id]}"/></svg><span class="tit">${title}${sub && `<small>${sub}</small>`}</span><span class="dato" data-dato="${id}">${value}</span>`;

function renderRes() {
  let pay = null, lines = [], error = '', vacation = '';
  try {
    pay = prenomina(allDays(), month, state.profile, state.overrides);
  } catch (e) { error = e.message; }
  try {
    const s = monthSummary(allDays(), month, state.profile, state.overrides);
    lines = s.lines;
    if (s.fallback) error ||= `No hay tarifas de ${month.slice(0, 4)}: se usan las de ${s.tarifaYear}.`;
    const v = vacationPay(allDays(), month.slice(0, 4), state.profile, state.overrides);
    if (v.base) vacation = `${row(`Variable en vacaciones ${month.slice(0, 4)}`, euro(v.total))}<small>${v.days} días × ${euro(v.perDay)}, art. 37. Estimación; se cobra en marzo de ${+month.slice(0, 4) + 1}.</small>`;
  } catch (e) { error ||= e.message; }
  const next = lines.filter(l => NEXT_MONTH.includes(l.id)).reduce((a, l) => a + Math.round(l.amount * 100), 0) / 100;
  const [prevName, thisName, nextName] = [-1, 0, 1].map(d => new Date(shift(month, d) + '-15T12:00:00').toLocaleDateString('es-ES', { month: 'long' }));
  const comparison = compareBody();
  const wrong = comparison.match(/No cuadran (\d+)/);
  $('#tab-res').innerHTML = monthBar() + (error ? `<div class="warn">${esc(error)}</div>` : '') +
    (pay ? `<div class="card hero"><div><small class="rotulo">${pay.irpf ? 'Vas a cobrar' : 'Neto sin IRPF'}</small><div class="total">${euro(pay.net)}</div><small>nómina de ${monthName(month)}, con pluses de ${prevName}</small></div>
      <label>Tu IRPF (%)<input id="irpf" type="number" inputmode="decimal" min="0" max="60" step="0.01" placeholder="Escríbelo para afinar el importe" value="${pay.irpf ?? ''}"></label>
      <small>Si comparas una nómina en PDF, se ajusta solo al de ese mes.</small><br>
      ${next ? `<small>Lo que generas este mes: ${euro(next)} brutos, en ${nextName}.</small>` : ''}</div>` +
      fold('nomina', head('nomina', `Nómina de ${thisName}`, `con pluses de ${prevName}`, `${euro(pay.gross)}<small>bruto</small>`), prodField(shift(month, -1)) + payslipDetail(pay)) : '') +
    fold('pluses', head('pluses', `Pluses de ${thisName}`, `se cobran en ${nextName}`, `${euro(next)}<small>bruto</small>`), prodField(month) + (lines.length ? generated(lines) : '<p>No hay turnos apuntados este mes.</p>')) +
    fold('ajustes', head('ajustes', 'Ajustes del mes', 'días de base y baja'), settingsFields(pay)) +
    fold('nominas', head('nominas', 'Mis nóminas', 'tus PDF guardados'), '<label>Subir nóminas (PDF, puedes elegir varias)<input type="file" id="subir" accept="application/pdf,.pdf" multiple></label><p class="mut" id="subidas" role="status"></p><div id="nominas"></div>') +
    fold('comparar', head('comparar', 'Comparar con mi nómina', monthName(month), wrong ? `<em class="mal">${wrong[1]} sin cuadrar</em>` : comparison.includes('Cuadran los') ? '<em class="bien">Cuadra</em>' : ''), comparison) +
    fold('anio', head('anio', `Año ${month.slice(0, 4)}`, 'horas y vacaciones'), yearCard() + (vacation ? `<hr>${vacation}` : '') + yearSummaryCard());
  paintPayslips();
  keepOpen();
}

function openDay(date) {
  const day = state.days[date];
  // los turnos más recientes, sin repetir: un toque los rellena y guarda
  const recent = [...new Map(Object.values(state.days).filter(d => d.segments.length).sort((a, b) => b.date.localeCompare(a.date))
    .map(d => [d.segments.map(s => `${s.start}–${s.end}`).join(' + '), d.segments])).entries()].slice(0, 4);
  const seg = i => day?.segments[i] ?? { start: '', end: '' };
  const dlg = $('#editor');
  const pair = (i, title) => `<div class="pair"><label>${title}: entrada<input type="time" name="s${i}" value="${seg(i).start}"></label><label>salida<input type="time" name="e${i}" value="${seg(i).end}"></label></div>`;
  const first = day?.type ?? (day?.segments[0] ? colourKey(day.segments[0].start, day.segments[0].end) : null);
  const shown = (first && state.profile.colors?.[first]) || (first ? defaultColour(first) : DEFAULTS.manana);
  // null: no se ha tocado; '': volver al color de la app
  let colour = null;
  const feast = holidayName(date, state.profile);
  dlg.innerHTML = `<form><h2>${new Date(date + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
    ${feast ? `<p class="mut">Festivo: ${feast}</p>` : ''}
    ${recent.length ? `<div class="chips">${recent.map(([label], i) => `<button type="button" data-shift="${i}">${label}</button>`).join('')}</div>` : ''}
    <div class="chips"><button type="button" data-off="libre">Día libre</button><button type="button" data-off="vacaciones">Vacaciones</button></div>
    ${state.profile.contract === 'parcial' ? `<label>Si es vacaciones: horas de ese día (pon esto antes de pulsar «Vacaciones»)<input type="number" name="vac" inputmode="decimal" min="0" max="12" step="0.01" value="${day?.vacMin ? +(day.vacMin / 60).toFixed(2) : ''}"></label>` : ''}
    ${pair(0, 'Turno')}
    <div class="warn" hidden></div>
    <button class="main wide">Guardar</button>
    <details class="mas" ${day?.segments[1] || day?.tag || day?.extraMin || day?.complementariaMin || day?.perentoriaMin || day?.perentoriaNocheMin ? 'open' : ''}><summary>Más opciones</summary>
    <label>Hasta el día (opcional): para libre, vacaciones (quitan los turnos) o la marca<input type="date" name="until" min="${date}"></label>
    <p class="mut">Jornada fraccionada (2º tramo)</p>${pair(1, '2º tramo')}
    <label class="row colour"><span>Color<br><small>Vale para todos los días con este horario. Las marcas tienen el suyo.</small></span><input type="color" id="colour" value="${shown}"></label>
    <button type="button" class="wide" data-a="uncolour">Quitar mi color</button>
    <label>Marca del turno<select name="tag"><option value="">Ninguna</option>${Object.entries(TAGS).map(([k, l]) => `<option value="${k}" ${day?.tag === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <button type="button" class="wide" data-a="mark">Poner la marca a los turnos hasta ese día</button>
    <div class="horas">${day?.extraMin ? `<label>Horas extra<input type="number" name="extra" min="0" max="12" step="0.01" value="${+(day.extraMin / 60).toFixed(2)}"></label>` : ''}
    ${state.profile.contract === 'parcial' || day?.complementariaMin ? `<label>Complementarias especiales<input type="number" name="compl" min="0" max="12" step="0.01" value="${+((day?.complementariaMin ?? 0) / 60).toFixed(2)}"></label>` : ''}
    <label>Horas perentorias<input type="number" name="per" min="0" max="12" step="0.01" value="${+((day?.perentoriaMin ?? 0) / 60).toFixed(2)}"></label>
    <label>Perentorias nocturnas<input type="number" name="pern" min="0" max="12" step="0.01" value="${+((day?.perentoriaNocheMin ?? 0) / 60).toFixed(2)}"></label></div>
    <button type="button" class="wide" data-a="rotate">Rellenar una rotación desde este día</button>
    </details>
    <div class="bar"><button type="button" data-a="del">Borrar día</button><button type="button" data-a="close">Cerrar</button></div></form>`;
  const form = dlg.querySelector('form');
  const swatch = form.querySelector('#colour');
  swatch.oninput = swatch.onchange = () => { colour = swatch.value; };
  // al escribir el horario, la muestra enseña el color que tiene ese horario
  form.addEventListener('input', e => {
    const { s0, e0 } = form.elements;
    if (colour !== null || e.target === swatch || !s0.value || !e0.value) return;
    const k = colourKey(s0.value, e0.value);
    swatch.value = state.profile.colors?.[k] ?? defaultColour(k);
  });
  form.onsubmit = e => {
    e.preventDefault();
    const v = n => form.elements[n].value;
    // los festivos salen solos del calendario; lo que ya se cambió a mano se conserva
    const { holiday, holidayNext } = withHolidays(day?.holidayManual ? day : { date }, state.profile);
    const next = {
      date, holiday, holidayNext, ...(day?.holidayManual && { holidayManual: true }),
      extraMin: +(form.elements.extra?.value ?? 0) * 60, complementariaMin: +(form.elements.compl?.value ?? 0) * 60, perentoriaMin: +v('per') * 60, perentoriaNocheMin: +v('pern') * 60,
      segments: [0, 1].map(i => ({ start: v('s' + i), end: v('e' + i) })).filter(s => s.start || s.end),
    };
    if (v('tag')) next.tag = v('tag');
    // en un día libre o de vacaciones se puede cambiar solo el color
    if (day?.type && !next.segments.length) { setColour([day.type], colour); persist(); dlg.close(); renderCal(); return; }
    const error = validateDay(next);
    if (error) { const w = dlg.querySelector('.warn'); w.textContent = error; w.hidden = false; return; }
    setColour(next.segments.map(x => colourKey(x.start, x.end)), colour);
    state.days[date] = next; persist(); dlg.close(); renderCal();
  };
  dlg.onclick = e => {
    const a = e.target.dataset?.a;
    if (a === 'close') dlg.close();
    if (a === 'rotate') return openRotation(date);
    if (a === 'uncolour') {
      colour = '';
      const { s0, e0 } = form.elements;
      swatch.value = defaultColour(s0.value ? colourKey(s0.value, e0.value) : day?.type ?? 'manana');
    }
    if (a === 'del') { delete state.days[date]; persist(); dlg.close(); renderCal(); }
    if (a === 'mark') {
      const until = form.elements.until.value;
      const warn = text => { const w = dlg.querySelector('.warn'); w.textContent = text; w.hidden = false; w.scrollIntoView({ block: 'nearest' }); };
      if (!until || until < date) return warn('Pon en «Hasta el día» la última fecha.');
      const r = markRange(state.days, date, until, form.elements.tag.value);
      const n = Object.keys(r.days).length;
      if (!n) return warn('No hay turnos apuntados en esas fechas.');
      Object.assign(state.days, r.days); persist(); dlg.close();
      notice = `Marca aplicada a ${n} turnos${r.skipped ? `; ${r.skipped} días sin turno se han dejado igual` : ''}.`;
      renderCal();
    }
    const off = e.target.dataset?.off;
    if (off) {
      const until = form.elements.until.value;
      const vacMin = off === 'vacaciones' ? Math.round((+form.elements.vac?.value || 0) * 60) : 0;
      for (let d = date; d === date || d <= until; d = new Date(Date.parse(d + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10)) {
        // unas vacaciones sustituyen a los turnos del rango; un rango de libres no los pisa
        if (off === 'vacaciones' || d === date || !state.days[d]?.segments.length) state.days[d] = { date: d, type: off, segments: [], ...(vacMin > 0 && { vacMin }) };
      }
      setColour([off], colour); persist(); dlg.close(); renderCal();
    }
    const chosen = e.target.dataset?.shift;
    if (chosen !== undefined) {
      const segments = recent[+chosen][1];
      [0, 1].forEach(i => { form.elements['s' + i].value = segments[i]?.start ?? ''; form.elements['e' + i].value = segments[i]?.end ?? ''; });
      form.requestSubmit();
    }
  };
  dlg.showModal();
}

const RATES = [['turnos2', 'Turnicidad 2 turnos (€/mes)'], ['turnos3', 'Turnicidad 3 turnos (€/mes)'], ['turnos4', 'Turnicidad 4 turnos (€/mes)'], ['turnos5', 'Turnicidad 5 turnos o más (€/mes)'], ['noche', 'Nocturnidad (€/h)'], ['festivo', 'Festivo (€/h)'], ['domingo', 'Domingo (€/h)'], ['madrugue', 'Madrugue (€/día)'], ['transporte', 'Transporte (€/día)'], ['manutencion', 'Manutención (€/día)'], ['supervision', 'Supervisión (€/mes)'], ['productividad', 'Productividad completa (€/trimestre)'], ['multitask', 'Multi-tasking (€/mes)'], ['jefatura', 'Jefatura (€/mes)'], ['ftp', 'FTP (€/mes)'], ['irregular', 'Jornada irregular (€/mes)']];
const FIXED = [['turnicidad', 'Turnicidad (trabajo a turnos)'], ['supervision', 'Supervisión'], ['jefatura', 'Agente jefe / jefatura'], ['multitask', 'Multi-tasking (rampa u operaciones, con funciones extra)'], ['ftp', 'Plus FTP'], ['irregular', 'Jornada irregular']];

const local = () => state.profile.local ?? MALAGA;
const APP_URL = 'https://rubenscalle.github.io/mi-turno-handling/';
const placeOf = code => ({ region: AIRPORTS[code].region, local: Object.keys(AIRPORTS[code].local) });

function renderPerOpen() { renderPer(); $('#fest').open = true; }

// el contrato se elige de una vez; por dentro son jornada, temporalidad y si es discontinuo.
// El fijo discontinuo se calcula como el parcial: por las horas de cada mes.
const KINDS = [['fc', 'Fijo a tiempo completo'], ['fp', 'Fijo a tiempo parcial'], ['fd', 'Fijo discontinuo'], ['ec', 'Eventual a tiempo completo'], ['ep', 'Eventual a tiempo parcial']];
const kindOf = p => p.temporal ? (p.contract === 'completo' ? 'ec' : 'ep') : p.discontinuo ? 'fd' : p.contract === 'completo' ? 'fc' : 'fp';
const fromKind = k => ({ contract: k === 'fc' || k === 'ec' ? 'completo' : 'parcial', temporal: k[0] === 'e', discontinuo: k === 'fd' });

// claro, oscuro o como el móvil: se fuerzan las reglas oscuras de la hoja de estilos
const DARK = '(prefers-color-scheme: dark)';
const darkRules = [...document.styleSheets].flatMap(s => [...s.cssRules]).filter(r => r.media?.mediaText.includes('prefers-color-scheme'));
function applyTheme() {
  const { theme } = state.profile;
  for (const r of darkRules) r.media.mediaText = theme === 'dark' ? 'all' : theme === 'light' ? 'not all' : DARK;
  // para que los desplegables y campos nativos sigan el mismo modo
  document.documentElement.style.colorScheme = theme ?? 'light dark';
}

function renderPer(message = '') {
  applyTheme();
  const p = state.profile;
  const { tarifa, year } = tarifaFor(+month.slice(0, 4), state.overrides);
  const opt = (value, label, current) => `<option value="${value}" ${String(current) === String(value) ? 'selected' : ''}>${label}</option>`;
  $('#tab-per').innerHTML = `${message ? `<div class="warn">${esc(message)}</div>` : ''}
  ${fold('p-puesto', head('puesto', 'Tu puesto', 'grupo, nivel y contrato', `Nivel ${['Entrada', 2, 3, 4, 5, 6, 7][p.level]}`), `
    <label>Grupo<select name="group">${opt('aux', 'Servicios auxiliares', p.group)}${opt('admin', 'Administrativos', p.group)}${opt('tec', 'Técnicos gestores', p.group)}</select></label>
    <label>Nivel<select name="level">${['Entrada', 2, 3, 4, 5, 6, 7].map((n, i) => opt(i, n, p.level)).join('')}</select></label>
    <label>Tu contrato<select name="kind">${KINDS.map(([v, l]) => opt(v, l, kindOf(p))).join('')}</select></label>
    ${p.contract === 'parcial' ? `<label>Porcentaje de jornada (%)<input name="jornada" type="number" inputmode="decimal" min="1" max="100" step="0.01" value="${p.jornada ?? ''}"></label>` : ''}
    <div class="row"><span>Horas al año<br><small>art. 31 del convenio de Azul Handling</small></span><b>${annualHours(p) === null ? 'Pon tu porcentaje' : `${num(annualHours(p))} h`}</b></div>
    <label>Pagas<select name="pagas">${opt(12, '12 (extras prorrateadas)', p.pagas ?? 12)}${opt(14, '14 (extras en julio y diciembre)', p.pagas ?? 12)}</select></label>`)}
  ${fold('p-pluses', head('pluses', 'Pluses fijos', 'los que cobras cada mes', FIXED.filter(([k]) => p.fixed[k] && (k !== 'turnicidad' || turnicidadAllowed(p))).length || ''), FIXED.map(([k, l]) => { const off = k === 'turnicidad' && !turnicidadAllowed(p); return `<label><input type="checkbox" name="fixed.${k}" ${p.fixed[k] && !off ? 'checked' : ''} ${off ? 'disabled' : ''}> ${l}</label>`; }).join('') +
    (turnicidadAllowed(p) ? `<label>Turnos distintos al mes, para la turnicidad (vacío: los cuento yo)<input name="shiftCount" type="number" min="0" max="20" value="${p.shiftCount ?? ''}"></label>`
      : '<small>La empresa solo paga la turnicidad a fijos a tiempo completo. La sentencia 16/2026 anuló ese límite: consulta a tu representante.</small>'))}
  ${fold('p-vac', head('anio', 'Vacaciones y horas', 'días y horas del año', `${p.vacationDays ?? 30} días`), `<label>Días naturales de vacaciones al año<input name="vacationDays" type="number" inputmode="numeric" min="0" max="60" value="${p.vacationDays ?? 30}"></label>
    <small>Los del convenio (30). Sirven para calcular el variable de vacaciones que te pagan.</small>
    <label>Turnos que no trabajas por vacaciones<input name="vacationShifts" type="number" inputmode="numeric" min="0" max="40" value="${p.vacationShifts ?? 21}"></label>
    <small>Con rotación 6x3 son 21: tres bloques de 6 y 3 sueltos. Sirven para calcular el exceso de jornada.</small>
    <label>Horas de ${month.slice(0, 4)} que no están en el calendario (anteriores, bajas, permisos)<input name="previous" type="number" inputmode="decimal" min="0" max="2000" step="0.01" value="${p.previousHours?.[month.slice(0, 4)] ?? ''}"></label>`)}
  <details class="card" id="fest" data-fold="p-fest" ${opened.has('p-fest') ? 'open' : ''}><summary>${head('fest', 'Festivos', 'según tu aeropuerto', airportOf(p) || 'a mano')}</summary>
    <label>Aeropuerto<select name="airport">${opt('', 'Otro (lo relleno a mano)', airportOf(p))}${Object.entries(AIRPORTS).map(([k, a]) => opt(k, a.label, airportOf(p))).join('')}</select></label>
    <label>Comunidad<select name="region">${REGIONS.map(([id, l]) => opt(id, l, p.region ?? 'andalucia')).join('')}</select></label>
    <ul class="fiestas">${holidaysOf(month.slice(0, 4), p).map(h => `<li><b>${new Date(h.date + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}</b><span>${h.name}</span>${local().includes(h.date) ? `<button type="button" data-local="${h.date}" aria-label="Quitar ${h.name}">✕</button>` : ''}</li>`).join('')}</ul>
    <p class="mut">Los de ${month.slice(0, 4)}. Los que tienen ✕ son los locales del municipio del aeropuerto (en Canarias, también el de la isla).</p>
    ${['BCN', 'GRO'].includes(airportOf(p)) ? '<div class="warn">Los locales de 2027 aún no están en los datos de la Generalitat. Cuando los sepas, añádelos aquí.</div>' : ''}
    <label>Añadir festivo local<input type="date" name="addLocal"></label>
    <p class="mut">Festivos de 2026 y 2027 según el BOE y los boletines de cada comunidad. Si tu aeropuerto no está, elige «Otro» y añádelos. No incluye el Valle de Arán.</p>
  </details>
  <details class="card" data-fold="p-importes" ${opened.has('p-importes') ? 'open' : ''}><summary>${head('importes', `Importes de ${year}`, 'precios del convenio')}</summary><p class="mut">Cambia los que no coincidan con tu nómina.</p>${year === 2026 ? '<p class="mut">Turnicidad según los turnos distintos al mes (art. 26.11).</p>' : ''}${RATES.map(([k, l]) => `<label>${l}<input type="number" step="0.01" min="0" name="rate.${k}" value="${tarifa[k]}"></label>`).join('')}
    <button id="reset">Volver a los importes del convenio</button></details>
  ${fold('p-compartir', head('compartir', 'Compartir la app', 'código QR y enlace'), `<img class="qr" src="qr.png" alt="Código QR con la dirección de la app" width="200" height="200">
    <p>Que tu compañero lo escanee con la cámara. Después, para instalarla:</p>
    <p><b>iPhone:</b> en Safari, botón Compartir y «Añadir a pantalla de inicio».<br><b>Android:</b> en Chrome, menú ⋮ e «Instalar aplicación» o «Añadir a pantalla de inicio».</p>
    <button type="button" class="main wide" id="share">Enviar el enlace</button><p class="mut" id="shared">${APP_URL}</p>
    <small>Se comparte solo la app, nunca tus turnos ni tus datos.</small>`)}
  ${fold('p-tema', head('tema', 'Apariencia', 'claro u oscuro', { light: 'Claro', dark: 'Oscuro' }[p.theme] ?? 'Auto'), `<label>Modo<select name="theme">${opt('', 'Automático (como el dispositivo)', p.theme ?? '')}${opt('light', 'Claro', p.theme)}${opt('dark', 'Oscuro', p.theme)}</select></label>`)}
  ${fold('p-copia', head('copia', 'Copia de seguridad', 'guardar o recuperar'), `<p class="mut">Tus turnos se guardan solos en este móvil. La copia sirve por si cambias de móvil o se borran los datos. Instala la app en la pantalla de inicio.</p>
    <button id="export">Guardar copia</button> <label>Restaurar copia<input type="file" id="import"${native ? '' : ' accept=".json,application/json"'}></label>`)}`;
  // una sola pestaña abierta a la vez
  for (const d of document.querySelectorAll('#tab-per details')) d.name = 'perfil';
  keepOpen();
}

$('#tab-per').addEventListener('change', async e => {
  const el = e.target;
  if (el.id === 'import') {
    try { store.importText(await el.files[0].text()); state = store.load(); localStorage.setItem(BACKUP, today); renderPer('Copia restaurada.'); }
    catch (err) { renderPer(err.message); }
    return;
  }
  if (!el.name) return; // los colores se tratan aparte
  if (el.name === 'airport') {
    if (el.value) Object.assign(state.profile, placeOf(el.value)); persist(); renderPerOpen(); return;
  }
  if (el.name === 'region') {
    // los locales de Málaga no tienen sentido fuera de Andalucía
    if (el.value !== 'andalucia' && local().join() === MALAGA.join()) state.profile.local = [];
    state.profile.region = el.value; persist(); renderPerOpen(); return;
  }
  if (el.name === 'addLocal') {
    if (el.value) { state.profile.local = [...new Set([...local(), el.value])].sort(); persist(); renderPerOpen(); }
    return;
  }
  const [group, key] = el.name.split('.');
  if (group === 'fixed') state.profile.fixed[key] = el.checked;
  else if (group === 'rate') {
    const { year } = tarifaFor(+month.slice(0, 4));
    const own = state.overrides[year] ??= {};
    if (el.value !== '' && +el.value >= 0) own[key] = +el.value; else delete own[key];
  }
  else if (group === 'pagas') state.profile.pagas = +el.value;
  else if (group === 'theme') { if (el.value) state.profile.theme = el.value; else delete state.profile.theme; applyTheme(); }
  else if (group === 'kind') Object.assign(state.profile, fromKind(el.value));
  else if (group === 'level') state.profile.level = +el.value;
  else if (group === 'shiftCount') state.profile.shiftCount = el.value === '' ? null : +el.value;
  else if (group === 'jornada') state.profile.jornada = el.value === '' ? null : Math.min(100, Math.max(0, +el.value));
  else if (group === 'vacationShifts') { if (el.value === '') delete state.profile.vacationShifts; else state.profile.vacationShifts = Math.min(40, Math.max(0, Math.round(+el.value))); }
  else if (group === 'vacationDays') state.profile.vacationDays = el.value === '' ? null : Math.min(60, Math.max(0, +el.value));
  else if (group === 'previous') (state.profile.previousHours ??= {})[month.slice(0, 4)] = Math.max(0, +el.value);
  else state.profile[group] = el.value;
  persist();
  if (group === 'jornada' || group === 'kind') renderPer();
});
$('#tab-per').addEventListener('click', e => {
  const gone = e.target.dataset.local;
  if (gone) { state.profile.local = local().filter(d => d !== gone); persist(); renderPerOpen(); }
  if (e.target.id === 'reset') { state.overrides = {}; persist(); renderPer('Importes restaurados.'); }
  if (e.target.id === 'share') {
    if (navigator.share) navigator.share({ title: 'Mi Turno Handling', url: APP_URL }).catch(() => {}); // cerrar el menú de compartir no es un error
    else navigator.clipboard?.writeText(APP_URL).then(() => { $('#shared').textContent = 'Enlace copiado.'; });
  }
  if (e.target.id === 'export') backupNow().then(msg => { if (msg) renderPer(msg); });
});

$('#tab-res').addEventListener('click', e => {
  if (!('clear' in e.target.dataset)) return;
  delete state.profile.real[month]; persist(); renderRes();
});

$('#tab-res').addEventListener('change', e => {
  const { id, value } = e.target;
  if (id === 'subir') { if (e.target.files.length) addPayslips([...e.target.files]); e.target.value = ''; return; }
  if (id === 'prod') (state.profile.productivity ??= {})[e.target.dataset.month] = +value;
  else if (id === 'base') (state.profile.baseDays ??= {})[month] = value === '' ? 30 : Math.min(30, Math.max(0, +value));
  else if (id === 'irpf') {
    const own = state.profile.irpfMonth ??= {};
    if (value === '') delete own[month]; else own[month] = Math.min(60, Math.max(0, +value));
  }
  else if (id === 'jornadames') {
    const own = state.profile.jornadaMonth ??= {};
    if (value === '') delete own[month]; else own[month] = Math.min(100, Math.max(1, +value));
  }
  else if (id === 'itbase') (state.profile.itBase ??= {})[month] = Math.max(0, +value);
  else return;
  persist(); renderRes();
});

const DOCS = { azul: 'Convenio Azul Handling', sector: 'Convenio del sector handling', revision2026: 'Revisión salarial 2026 (sector)', sentencia: 'Sentencia 16/2026', sentenciaTS: 'Sentencia del Supremo (sector)', lgtbi: 'Medidas LGTBI (sector)', estatuto: 'Estatuto de los Trabajadores' };
let articles;
// fechas de publicación en el BOE; del Estatuto, la última actualización del texto consolidado. Revisados el 28/12/2026
const boe = (day, id) => `https://www.boe.es/boe/dias/${day}/pdfs/${id}.pdf`;
const SOURCES = [
  ['azul', 'BOE del 02/08/2025', boe('2025/08/02', 'BOE-A-2025-16042')],
  ['sentencia', 'BOE del 16/02/2026', boe('2026/02/16', 'BOE-A-2026-3598')],
  ['sector', 'BOE del 17/10/2022; art. 19 cambiado el 17/01/2026', boe('2022/10/17', 'BOE-A-2022-16972')],
  ['sentenciaTS', 'BOE del 03/11/2025', boe('2025/11/03', 'BOE-A-2025-22225')],
  ['lgtbi', 'BOE del 17/01/2026', boe('2026/01/17', 'BOE-A-2026-1053')],
  ['revision2026', 'BOE del 26/03/2026', boe('2026/03/26', 'BOE-A-2026-7015')],
  ['estatuto', 'Actualizado el 25/11/2026', 'https://www.boe.es/buscar/act.php?id=BOE-A-2015-11430'],
];
const sourceList = () => `<p class="mut">Escribe una palabra para buscar en estos documentos. Toca uno para abrirlo entero en el BOE.</p>
  <div class="card">${SOURCES.map(([id, date, url]) => `<a class="doc" href="${url}" target="_blank" rel="noopener"><b>${DOCS[id]}</b><small>${date}</small></a>`).join('')}</div>
  <p class="mut">Textos revisados en la app el 28/12/2026.</p>`;
// documento elegido en los filtros; '' = todos
let docFilter = '';
function marked(text, query) {
  let out = '', last = 0;
  for (const [a, b] of marks(text, query)) { out += `${esc(text.slice(last, a))}<mark>${esc(text.slice(a, b))}</mark>`; last = b; }
  return out + esc(text.slice(last));
}
// el trozo alrededor de la primera coincidencia, para saber de qué va sin abrirlo
function snippet(text, query) {
  const [hit] = marks(text, query);
  if (!hit) return '';
  const from = Math.max(0, hit[0] - 60), to = Math.min(text.length, hit[1] + 90);
  return `<p class="trozo">${from ? '…' : ''}${marked(text.slice(from, to).replace(/\s+/g, ' '), query)}${to < text.length ? '…' : ''}</p>`;
}
const result = q => a => `<details class="card"><summary>${a.art ? `Art. ${a.art} · ` : ''}${esc(a.title)}<br><small>${DOCS[a.doc]}</small>${snippet(a.text, q)}</summary>
  ${a.flag ? `<div class="warn">${esc(a.flag)}</div>` : ''}<pre>${marked(a.text, q)}</pre></details>`;
async function renderSearch() {
  const q = $('#q').value;
  try { articles ??= await (await fetch('data/convenios.json')).json(); }
  catch { $('#results').textContent = 'No se han podido cargar los convenios.'; return; }
  if (!q.trim()) { docFilter = ''; $('#results').innerHTML = sourceList(); return; }
  const { exact, loose } = search(articles, q);
  const main = exact.length ? exact : loose;
  if (!main.length) { $('#results').innerHTML = '<p>Sin resultados.</p>'; return; }
  const count = main.reduce((n, a) => ({ ...n, [a.doc]: (n[a.doc] ?? 0) + 1 }), {});
  if (!count[docFilter]) docFilter = '';
  const only = list => list.filter(a => !docFilter || a.doc === docFilter).slice(0, 40).map(result(q)).join('');
  const chip = (id, label, n) => `<button type="button" data-doc="${id}" class="${docFilter === id ? 'on' : ''}">${label} (${n})</button>`;
  const several = q.trim().includes(' ');
  $('#results').innerHTML = `<p class="mut">${exact.length ? `«${esc(q.trim())}» aparece en ${exact.length} ${exact.length === 1 ? 'apartado' : 'apartados'}.` : `No aparece «${esc(q.trim())}» seguido. Estos tienen todas las palabras, pero sueltas.`}</p>
    <div class="chips">${chip('', 'Todos', main.length)}${SOURCES.filter(([id]) => count[id]).map(([id]) => chip(id, DOCS[id], count[id])).join('')}</div>
    ${only(main)}
    ${exact.length && several && loose.length ? `<details><summary>Ver ${loose.length} más con las palabras sueltas</summary>${only(loose)}</details>` : ''}`;
}
$('#results').addEventListener('click', e => {
  const b = e.target.closest('[data-doc]');
  if (b) { docFilter = b.dataset.doc; renderSearch(); }
});
$('#q').addEventListener('input', renderSearch);

const renders = { cal: renderCal, res: renderRes, con: renderSearch, per: renderPer };
let tab = 'cal';
document.addEventListener('click', e => {
  const t = e.target.closest('[data-tab],[data-date],[data-m],[data-imp],[data-backup]');
  if (!t) return;
  if (t.dataset.date) return openDay(t.dataset.date);
  if ('imp' in t.dataset) return openImport();
  if ('backup' in t.dataset) return backupNow().then(msg => { notice = msg ?? ''; renderCal(); });
  if (t.dataset.m) { month = shift(month, +t.dataset.m); return renders[tab](); }
  tab = t.dataset.tab;
  for (const b of document.querySelectorAll('nav button')) b.classList.toggle('on', b === t);
  for (const k of Object.keys(renders)) $('#tab-' + k).hidden = k !== tab;
  renders[tab]();
});

// Datos obligatorios antes de usar la app: sin ellos los cálculos saldrían con valores inventados.
function openStart(error = '') {
  const p = state.profile;
  // quien ya usaba la app ve sus datos puestos; alguien nuevo tiene que elegirlos
  const used = Object.keys(state.days).length > 0 || p.irpf != null;
  const select = (name, label, options, current) => `<label>${label}<select name="${name}" required><option value="">Elige…</option>${options.map(([v, l]) => `<option value="${v}" ${String(current) === String(v) ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
  const dlg = $('#start');
  dlg.innerHTML = `<form><h2>Antes de empezar</h2>
    <p class="mut">Salen en tu nómina; solo el IRPF es opcional. Se guardan solo en este móvil y puedes cambiarlos en Perfil.</p>
    ${error ? `<div class="warn">${esc(error)}</div>` : ''}
    ${select('airport', 'Tu aeropuerto (para los festivos)', [...Object.entries(AIRPORTS).map(([k, a]) => [k, a.label]), ['otro', 'Otro']], used ? airportOf(p) || 'otro' : '')}
    ${select('group', 'Grupo', [['aux', 'Servicios auxiliares'], ['admin', 'Administrativos'], ['tec', 'Técnicos gestores']], used ? p.group : '')}
    ${select('level', 'Nivel', ['Entrada', 2, 3, 4, 5, 6, 7].map((n, i) => [i, n]), used ? p.level : '')}
    ${select('kind', 'Tu contrato', KINDS, used && p.temporal !== undefined ? kindOf(p) : '')}
    <label hidden>Porcentaje de jornada (%)<input name="jornada" type="number" inputmode="decimal" min="1" max="100" step="0.01" value="${p.jornada ?? ''}"></label>
    ${select('pagas', 'Pagas', [[12, '12 (extras prorrateadas)'], [14, '14 (extras en julio y diciembre)']], p.pagas ?? '')}
    <label>IRPF actual (%, opcional), luego se cambia cada mes en Resumen<input name="irpf" type="number" inputmode="decimal" min="0" max="60" step="0.01" value="${p.irpf ?? ''}"></label>
    <p class="mut">Pluses fijos: marca solo los que cobres.</p>
    ${FIXED.map(([k, l]) => `<label><input type="checkbox" name="fixed.${k}" ${p.fixed[k] ? 'checked' : ''}> ${l}</label>`).join('')}
    <button class="main wide">Guardar y empezar</button>
    <label>¿Ya tienes una copia de seguridad? Restáurala<input type="file" name="copy"${native ? '' : ' accept=".json,application/json"'}></label></form>`;
  const form = dlg.querySelector('form');
  const part = () => {
    const partial = !!form.elements.kind.value && fromKind(form.elements.kind.value).contract === 'parcial';
    form.elements.jornada.closest('label').hidden = !partial;
    form.elements.jornada.required = partial;
    const turn = form.elements['fixed.turnicidad'];
    turn.disabled = !!form.elements.kind.value && !turnicidadAllowed(fromKind(form.elements.kind.value));
    if (turn.disabled) turn.checked = false;
  };
  part();
  form.onchange = async e => {
    if (e.target.name !== 'copy') return part();
    try { store.importText(await e.target.files[0].text()); state = store.load(); }
    catch (err) { return openStart(err.message); }
    if (state.profile.ready) { dlg.close(); renderCal(); } else openStart();
  };
  form.onsubmit = e => {
    e.preventDefault();
    const v = name => form.elements[name].value;
    const fixed = Object.fromEntries(FIXED.map(([k]) => [k, form.elements['fixed.' + k].checked]));
    if (fixed.turnicidad && (fixed.irregular || fixed.ftp)) {
      const w = form.querySelector('.warn') ?? form.querySelector('h2').appendChild(Object.assign(document.createElement('div'), { className: 'warn' }));
      w.textContent = 'La turnicidad no se cobra junto con la jornada irregular ni con el plus FTP (art. 26).';
      return w.scrollIntoView();
    }
    Object.assign(state.profile, { group: v('group'), level: +v('level'), ...fromKind(v('kind')),
      pagas: +v('pagas'), irpf: v('irpf') === '' ? null : +v('irpf'), fixed, ready: true });
    if (state.profile.contract === 'parcial') state.profile.jornada = +v('jornada');
    if (AIRPORTS[v('airport')]) Object.assign(state.profile, placeOf(v('airport')));
    persist(); dlg.close(); renders[tab]();
  };
  if (!dlg.open) dlg.showModal();
}
$('#start').addEventListener('cancel', e => e.preventDefault());

// los datos están guardados en el móvil: recargar solo trae la última versión de la app
$('#refresh').addEventListener('click', async () => {
  try { await (await navigator.serviceWorker?.getRegistration())?.update(); } catch { /* sin conexión se recarga con lo guardado */ }
  location.reload();
});

for (const id of ['#tab-res', '#tab-per']) {
  $(id).addEventListener('change', e => {
    const { cycle } = e.target.dataset;
    if (cycle) {
      const own = (state.profile.cycle ??= {})[month.slice(0, 4)] ??= {};
      if (cycle === 'rot') { own.rot = e.target.value; delete own.pos; }
      else if (e.target.value === '') delete own.pos;
      else own.pos = +e.target.value;
    } else return;
    persist(); renders[tab]();
  });
}

// deslizar el dedo sobre el calendario: hacia arriba, mes siguiente; hacia abajo, el anterior. Fuera de él la página se desplaza normal
let swipe = null;
$('#tab-cal').addEventListener('touchstart', e => {
  swipe = e.touches.length === 1 && e.target.closest('.grid') ? e.touches[0] : null;
}, { passive: true });
$('#tab-cal').addEventListener('touchend', e => {
  if (!swipe) return;
  const dx = e.changedTouches[0].clientX - swipe.clientX, dy = e.changedTouches[0].clientY - swipe.clientY;
  swipe = null;
  if (Math.abs(dy) < 50 || Math.abs(dy) < Math.abs(dx) * 1.5) return;
  e.preventDefault(); // que soltar el dedo no abra además el día
  month = shift(month, dy < 0 ? 1 : -1);
  renderCal();
});

// el botón de la cabecera cambia al modo contrario del que se está viendo; "Automático" se recupera en Perfil
$('#theme').onclick = () => {
  const dark = (state.profile.theme ?? (matchMedia(DARK).matches ? 'dark' : 'light')) === 'dark';
  state.profile.theme = dark ? 'light' : 'dark';
  persist();
  applyTheme();
  const pick = $('[name=theme]');
  if (pick) pick.value = state.profile.theme;
};
applyTheme();
renderCal();
// Chrome deja cerrar a la segunda pulsación de «atrás»: se vuelve a abrir
$('#start').addEventListener('close', () => { if (!state.profile.ready) openStart(); });
if (!state.profile.ready) openStart();
if (!native) navigator.serviceWorker?.register('sw.js');
