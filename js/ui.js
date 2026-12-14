import { monthSummary, validateDay } from './calc.js';
import { createStore } from './store.js';
import { search } from './search.js';
import { tarifaFor } from './tarifas.js';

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
// solo los horarios apuntados: las horas extra y perentorias van aparte, en sus líneas
const worked = s => `${num(s.workedMin / 60)} h · ${s.workedDays} ${s.workedDays === 1 ? 'día' : 'días'}`;
const monthHours = () => monthSummary(Object.values(state.days), month, { ...state.profile, fixed: {} }, state.overrides);
const monthName = m => new Date(m + '-15T12:00:00').toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
const shift = (m, d) => { const [y, mm] = m.split('-').map(Number); const t = new Date(Date.UTC(y, mm - 1 + d, 1)); return t.toISOString().slice(0, 7); };
const persist = () => store.save(state);

const monthBar = () => `<div class="bar"><button data-m="-1" aria-label="Mes anterior">‹</button><h2>${monthName(month)}</h2><button data-m="1" aria-label="Mes siguiente">›</button></div>`;

function renderCal() {
  const [y, m] = month.split('-').map(Number);
  const first = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  let cells = ['L', 'M', 'X', 'J', 'V', 'S', 'D'].map(d => `<span>${d}</span>`).join('') + '<span></span>'.repeat(first);
  for (let i = 1; i <= count; i++) {
    const date = `${month}-${String(i).padStart(2, '0')}`;
    const day = state.days[date];
    cells += `<button data-date="${date}" class="${day ? 'work' : ''} ${day?.holiday ? 'fest' : ''} ${date === today ? 'today' : ''}"><b>${i}</b>${(day?.segments ?? []).map(s => `<i>${s.start}</i><i>${s.end}</i>`).join('')}</button>`;
  }
  $('#tab-cal').innerHTML = monthBar() + `<div class="grid">${cells}</div><div class="card row"><span>Horas del mes</span><b>${worked(monthHours())}</b></div><p class="mut">Toca un día para apuntar tu turno. Borde rojo: festivo.</p>`;
}

function renderRes() {
  let body;
  try {
    const s = monthSummary(Object.values(state.days), month, state.profile, state.overrides);
    body = (s.fallback ? `<div class="warn">No hay tarifas de ${month.slice(0, 4)}: se usan las de ${s.tarifaYear}. Comprueba los importes en Perfil.</div>` : '') +
      (s.lines.length ? `<div class="card row"><span>Horas del mes</span><b>${worked(s)}</b></div><div class="card row hero"><span>Total variables<br><small>bruto</small></span><span class="total">${euro(s.total)}</span></div>` + s.lines.map(l => `<div class="card"><div class="row"><b>${esc(l.label)}</b><b>${euro(l.amount)}</b></div>
        <small>${num(l.qty)} ${plural(l.unit, l.qty)} · ${esc(l.article)}</small>${l.note ? `<div class="warn">${esc(l.note)}</div>` : ''}</div>`).join('')
        : '<p>No hay turnos apuntados este mes.</p>') +
      '<p class="mut">Los variables se cobran en la nómina del mes siguiente (art. 28); turnicidad, supervisión y otros fijos, en la del propio mes. No incluye salario base, IRPF ni descuentos. Orientativo.</p>';
  } catch (e) { body = `<div class="warn">${esc(e.message)}</div>`; }
  $('#tab-res').innerHTML = monthBar() + body;
}

function openDay(date) {
  const day = state.days[date];
  // los turnos más recientes, sin repetir: un toque los rellena y guarda
  const recent = [...new Map(Object.values(state.days).sort((a, b) => b.date.localeCompare(a.date))
    .map(d => [d.segments.map(s => `${s.start}–${s.end}`).join(' + '), d.segments])).entries()].slice(0, 4);
  const seg = i => day?.segments[i] ?? { start: '', end: '' };
  const dlg = $('#editor');
  const pair = (i, title) => `<div class="pair"><label>${title}: entrada<input type="time" name="s${i}" value="${seg(i).start}"></label><label>salida<input type="time" name="e${i}" value="${seg(i).end}"></label></div>`;
  dlg.innerHTML = `<form><h2>${new Date(date + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
    ${recent.length ? `<div class="chips">${recent.map(([label], i) => `<button type="button" data-shift="${i}">${label}</button>`).join('')}</div>` : ''}
    ${pair(0, 'Turno')}<details ${day?.segments[1] ? 'open' : ''}><summary>Jornada fraccionada (2º tramo)</summary>${pair(1, '2º tramo')}</details>
    <label><input type="checkbox" name="holiday" ${day?.holiday ? 'checked' : ''}> Es festivo</label>
    <label><input type="checkbox" name="holidayNext" ${day?.holidayNext ? 'checked' : ''}> El día siguiente es festivo (si sales después de medianoche)</label>
    <div class="pair"><label>Horas extra<input type="number" name="extra" min="0" max="12" step="0.01" value="${+((day?.extraMin ?? 0) / 60).toFixed(2)}"></label>
    <label>Horas perentorias<input type="number" name="per" min="0" max="12" step="0.01" value="${+((day?.perentoriaMin ?? 0) / 60).toFixed(2)}"></label>
    <label>Perentorias nocturnas<input type="number" name="pern" min="0" max="12" step="0.01" value="${+((day?.perentoriaNocheMin ?? 0) / 60).toFixed(2)}"></label></div>
    <div class="warn" hidden></div>
    <button class="main wide">Guardar</button>
    <div class="bar"><button type="button" data-a="del">Borrar día</button><button type="button" data-a="close">Cerrar</button></div></form>`;
  const form = dlg.querySelector('form');
  form.onsubmit = e => {
    e.preventDefault();
    const v = n => form.elements[n].value;
    const next = {
      date, holiday: form.elements.holiday.checked, holidayNext: form.elements.holidayNext.checked,
      extraMin: +v('extra') * 60, perentoriaMin: +v('per') * 60, perentoriaNocheMin: +v('pern') * 60,
      segments: [0, 1].map(i => ({ start: v('s' + i), end: v('e' + i) })).filter(s => s.start || s.end),
    };
    const error = validateDay(next);
    if (error) { const w = dlg.querySelector('.warn'); w.textContent = error; w.hidden = false; return; }
    state.days[date] = next; persist(); dlg.close(); renderCal();
  };
  dlg.onclick = e => {
    const a = e.target.dataset?.a;
    if (a === 'close') dlg.close();
    if (a === 'del') { delete state.days[date]; persist(); dlg.close(); renderCal(); }
    const chosen = e.target.dataset?.shift;
    if (chosen !== undefined) {
      const segments = recent[+chosen][1];
      [0, 1].forEach(i => { form.elements['s' + i].value = segments[i]?.start ?? ''; form.elements['e' + i].value = segments[i]?.end ?? ''; });
      form.requestSubmit();
    }
  };
  dlg.showModal();
}

const RATES = [['noche', 'Nocturnidad (€/h)'], ['festivo', 'Festivo (€/h)'], ['domingo', 'Domingo (€/h)'], ['madrugue', 'Madrugue (€/día)'], ['transporte', 'Transporte (€/día)'], ['manutencion', 'Manutención (€/día)'], ['supervision', 'Supervisión (€/mes)'], ['jefatura', 'Jefatura (€/mes)'], ['ftp', 'FTP (€/mes)'], ['irregular', 'Jornada irregular (€/mes)']];
const FIXED = [['turnicidad', 'Turnicidad (trabajo a turnos)'], ['supervision', 'Supervisión'], ['jefatura', 'Agente jefe / jefatura'], ['ftp', 'Plus FTP'], ['irregular', 'Jornada irregular']];

function renderPer(message = '') {
  const p = state.profile;
  const { tarifa, year } = tarifaFor(+month.slice(0, 4), state.overrides);
  const opt = (value, label, current) => `<option value="${value}" ${String(current) === String(value) ? 'selected' : ''}>${label}</option>`;
  $('#tab-per').innerHTML = `${message ? `<div class="warn">${esc(message)}</div>` : ''}
  <div class="card"><h2>Tu puesto</h2>
    <label>Grupo<select name="group">${opt('aux', 'Servicios auxiliares', p.group)}${opt('admin', 'Administrativos', p.group)}${opt('tec', 'Técnicos gestores', p.group)}</select></label>
    <label>Nivel<select name="level">${['Entrada', 2, 3, 4, 5, 6, 7].map((n, i) => opt(i, n, p.level)).join('')}</select></label>
    <label>Contrato<select name="contract">${opt('completo', 'Tiempo completo', p.contract)}${opt('parcial', 'Tiempo parcial', p.contract)}</select></label>
    <label>Turnos distintos al mes (vacío: los cuento yo)<input name="shiftCount" type="number" min="0" max="20" value="${p.shiftCount ?? ''}"></label>
    ${FIXED.map(([k, l]) => `<label><input type="checkbox" name="fixed.${k}" ${p.fixed[k] ? 'checked' : ''}> ${l}</label>`).join('')}
  </div>
  <details class="card"><summary>Importes de ${year} (cambia los que no coincidan)</summary>${RATES.map(([k, l]) => `<label>${l}<input type="number" step="0.01" min="0" name="rate.${k}" value="${tarifa[k]}"></label>`).join('')}
    <button id="reset">Volver a los importes del convenio</button></details>
  <div class="card"><h2>Copia de seguridad</h2><p class="mut">Tus datos solo están en este móvil. Instala la app en la pantalla de inicio y guarda una copia de vez en cuando.</p>
    <button id="export">Guardar copia</button> <label>Restaurar copia<input type="file" id="import" accept=".json,application/json"></label></div>`;
}

$('#tab-per').addEventListener('change', async e => {
  const el = e.target;
  if (el.id === 'import') {
    try { store.importText(await el.files[0].text()); state = store.load(); renderPer('Copia restaurada.'); }
    catch (err) { renderPer(err.message); }
    return;
  }
  const [group, key] = el.name.split('.');
  if (group === 'fixed') state.profile.fixed[key] = el.checked;
  else if (group === 'rate') {
    const { year } = tarifaFor(+month.slice(0, 4));
    const own = state.overrides[year] ??= {};
    if (el.value !== '' && +el.value >= 0) own[key] = +el.value; else delete own[key];
  }
  else if (group === 'level') state.profile.level = +el.value;
  else if (group === 'shiftCount') state.profile.shiftCount = el.value === '' ? null : +el.value;
  else state.profile[group] = el.value;
  persist();
});
$('#tab-per').addEventListener('click', e => {
  if (e.target.id === 'reset') { state.overrides = {}; persist(); renderPer('Importes restaurados.'); }
  if (e.target.id === 'export') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([store.exportText()], { type: 'application/json' }));
    a.download = 'mi-turno-copia.json'; a.click(); URL.revokeObjectURL(a.href);
  }
});

const DOCS = { azul: 'Convenio Azul Handling', sector: 'Convenio del sector handling', revision2026: 'Revisión salarial 2026 (sector)', sentencia: 'Sentencia 16/2026' };
let articles;
async function renderSearch() {
  const q = $('#q').value;
  try { articles ??= await (await fetch('data/convenios.json')).json(); }
  catch { $('#results').textContent = 'No se han podido cargar los convenios.'; return; }
  const found = search(articles, q);
  $('#results').innerHTML = !q.trim() ? '<p class="mut">Escribe una palabra. Incluye el convenio de Azul, el del sector, la revisión de 2026 y la sentencia.</p>'
    : found.length ? found.slice(0, 40).map(a => `<details class="card"><summary>${a.art ? `Art. ${a.art} · ` : ''}${esc(a.title)}<br><small>${DOCS[a.doc]}</small></summary>
      ${a.flag ? `<div class="warn">${esc(a.flag)}</div>` : ''}<pre>${esc(a.text)}</pre></details>`).join('') : '<p>Sin resultados.</p>';
}
$('#q').addEventListener('input', renderSearch);

const renders = { cal: renderCal, res: renderRes, con: renderSearch, per: renderPer };
let tab = 'cal';
document.addEventListener('click', e => {
  const t = e.target.closest('[data-tab],[data-date],[data-m]');
  if (!t) return;
  if (t.dataset.date) return openDay(t.dataset.date);
  if (t.dataset.m) { month = shift(month, +t.dataset.m); return renders[tab](); }
  tab = t.dataset.tab;
  for (const b of document.querySelectorAll('nav button')) b.classList.toggle('on', b === t);
  for (const k of Object.keys(renders)) $('#tab-' + k).hidden = k !== tab;
  renders[tab]();
});

renderCal();
navigator.serviceWorker?.register('sw.js');
