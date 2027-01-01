import { REGIONS } from './holidays.js';

const KEY = 'miturno';
const empty = () => ({ version: 1, profile: { group: 'aux', level: 0, contract: 'completo', shiftCount: null, fixed: {}, alias: '' }, days: {}, overrides: {} });
const time = /^([01]\d|2[0-3]):[0-5]\d$/;

const isObj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const amount = x => Number.isFinite(x) && x >= 0;
const optional = (x, test) => x === undefined || test(x);

function validDay(key, d) {
  return /^\d{4}-\d{2}-\d{2}$/.test(key) && isObj(d) && d.date === key &&
    Array.isArray(d.segments) && d.segments.length <= 2 &&
    (d.type === undefined ? d.segments.length >= 1 : ['libre', 'vacaciones'].includes(d.type) && d.segments.length === 0) &&
    d.segments.every(x => isObj(x) && time.test(x.start) && time.test(x.end)) &&
    optional(d.tag, v => (d.type === undefined || (d.type === 'libre' && v === 'cambio')) && ['tarde', 'falta', 'baja', 'accidente', 'permiso', 'sindical', 'suspension', 'cambio', 'arco', 'formacion', 'curso'].includes(v)) &&
    ['holiday', 'holidayNext'].every(k => optional(d[k], v => typeof v === 'boolean')) &&
    ['vacMin', 'extraMin', 'complementariaMin', 'perentoriaMin', 'perentoriaNocheMin'].every(k => optional(d[k], amount));
}

// la marca marrón se llamó 'justificada' por error: es una llegada tarde
const migrate = s => { for (const d of Object.values(s?.days ?? {})) if (d?.tag === 'justificada') d.tag = 'tarde'; return s; };

function check(s) {
  const bad = new Error('El archivo no es una copia válida de Mi Turno.');
  if (!isObj(s) || s.version !== 1 || !isObj(s.profile) || !isObj(s.days) || !optional(s.overrides, isObj)) throw bad;
  const profile = { ...empty().profile, ...s.profile };
  const ok = ['aux', 'admin', 'tec'].includes(profile.group) && [0, 1, 2, 3, 4, 5, 6].includes(profile.level) &&
    ['completo', 'parcial'].includes(profile.contract) && (profile.shiftCount === null || amount(profile.shiftCount)) &&
    optional(profile.region, v => REGIONS.some(([id]) => id === v)) &&
    optional(profile.local, v => Array.isArray(v) && v.every(x => /^\d{4}-\d{2}-\d{2}$/.test(x))) &&
    optional(profile.jornada, v => v === null || (amount(v) && v <= 100)) &&
    optional(profile.previousHours, o => isObj(o) && Object.values(o).every(amount)) &&
    optional(profile.theme, v => v === 'light' || v === 'dark') &&
    optional(profile.vacationShifts, v => amount(v) && v <= 40) &&
    optional(profile.vacationDays, v => v === null || (amount(v) && v <= 366)) &&
    optional(profile.baseDays, o => isObj(o) && Object.values(o).every(v => amount(v) && v <= 30)) &&
    optional(profile.productivity, o => isObj(o) && Object.values(o).every(v => [0, 30, 70, 100].includes(v))) &&
    optional(profile.irpf, v => v === null || (amount(v) && v <= 60)) &&
    optional(profile.pagas, v => v === 12 || v === 14) &&
    optional(profile.temporal, v => typeof v === 'boolean') &&
    optional(profile.discontinuo, v => typeof v === 'boolean') &&
    optional(profile.ready, v => typeof v === 'boolean') &&
    optional(profile.real, o => isObj(o) && Object.values(o).every(m => isObj(m) && Object.values(m).every(Number.isFinite))) &&
    optional(profile.itBase, o => isObj(o) && Object.values(o).every(amount)) &&
    optional(profile.irpfMonth, o => isObj(o) && Object.values(o).every(v => amount(v) && v <= 60)) &&
    optional(profile.jornadaMonth, o => isObj(o) && Object.values(o).every(v => amount(v) && v <= 100)) &&
    optional(profile.colors, o => isObj(o) && Object.values(o).every(v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v))) &&
    optional(profile.cycle, o => isObj(o) && Object.values(o).every(c => isObj(c) && optional(c.rot, v => ['6x3', '4x2', '5x2'].includes(v)) && optional(c.pos, v => Number.isInteger(v) && v >= 1 && v <= 9) && optional(c.vac, v => amount(v) && v <= 40) && optional(c.hours, v => amount(v) && v <= 12))) &&
    isObj(profile.fixed) && Object.values(profile.fixed).every(v => typeof v === 'boolean') &&
    Object.entries(s.days).every(([k, d]) => validDay(k, d)) &&
    Object.entries(s.overrides ?? {}).every(([year, o]) => /^\d{4}$/.test(year) && isObj(o) && Object.values(o).every(amount));
  if (!ok) throw bad;
  return { version: 1, profile, days: s.days, overrides: s.overrides ?? {} };
}

export function createStore(storage) {
  const load = () => { const raw = storage.getItem(KEY); return raw ? migrate(JSON.parse(raw)) : empty(); };
  const save = state => storage.setItem(KEY, JSON.stringify(state));
  return {
    load, save,
    exportText: () => JSON.stringify(load()),
    importText(text) {
      let data;
      try { data = JSON.parse(text); } catch { throw new Error('El archivo no es una copia válida de Mi Turno.'); }
      save(check(migrate(data)));
    },
  };
}
