import { HOLIDAYS } from './holidays-data.js';

export const REGIONS = [['nacional', 'Solo festivos nacionales'], ['andalucia', 'Andalucía'], ['aragon', 'Aragón'], ['asturias', 'Asturias'], ['baleares', 'Illes Balears'], ['canarias', 'Canarias'], ['cantabria', 'Cantabria'], ['castillalamancha', 'Castilla-La Mancha'], ['castillayleon', 'Castilla y León'], ['cataluna', 'Cataluña'], ['valencia', 'Comunitat Valenciana'], ['extremadura', 'Extremadura'], ['galicia', 'Galicia'], ['rioja', 'La Rioja'], ['madrid', 'Comunidad de Madrid'], ['murcia', 'Región de Murcia'], ['navarra', 'Navarra'], ['paisvasco', 'País Vasco'], ['ceuta', 'Ceuta'], ['melilla', 'Melilla']];

// Locales de Málaga capital (según cuestioneslaborales.es; BOJA sin leer).
export const MALAGA = ['2026-08-19', '2026-09-08', '2027-08-19', '2027-09-08'];

// place = { region, local }: sin elegir, Andalucía y Málaga capital.
export const isHoliday = (date, { region = 'andalucia', local = MALAGA } = {}) =>
  (HOLIDAYS[region] ?? HOLIDAYS.nacional).includes(date) || local.includes(date);

const nextDate = date => new Date(Date.parse(date + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);

// nombres: fijos por mes y día; Semana Santa por fecha. De otras comunidades solo se nombran los nacionales.
const FIXED_NAMES = { '01-01': 'Año Nuevo', '01-06': 'Reyes', '05-01': 'Fiesta del Trabajo', '08-15': 'Asunción', '10-12': 'Fiesta Nacional',
  '11-01': 'Todos los Santos', '12-06': 'Constitución', '12-08': 'Inmaculada', '12-25': 'Navidad' };
const EASTER = { '2026-04-02': 'Jueves Santo', '2026-04-03': 'Viernes Santo', '2027-03-25': 'Jueves Santo', '2027-03-26': 'Viernes Santo' };
const MALAGA_NAMES = { '08-19': 'Incorporación a la Corona de Castilla', '09-08': 'Virgen de la Victoria, patrona' };

export function holidayName(date, { region = 'andalucia', local = MALAGA } = {}) {
  if (!isHoliday(date, { region, local })) return '';
  if (local.includes(date)) return (MALAGA.includes(date) && MALAGA_NAMES[date.slice(5)]) || 'Festivo local';
  const named = d => FIXED_NAMES[d.slice(5)] ?? (region === 'andalucia' && d.slice(5) === '02-28' ? 'Día de Andalucía' : undefined);
  const own = EASTER[date] ?? named(date);
  if (own) return own;
  // un lunes festivo sin nombre propio recoge el que cayó en domingo
  const before = new Date(Date.parse(date + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10);
  if (new Date(date + 'T00:00:00Z').getUTCDay() === 1 && named(before)) return `${named(before)} (trasladado)`;
  return 'Festivo autonómico';
}

export const holidaysOf = (year, place = {}) => [...new Set([...(HOLIDAYS[place.region ?? 'andalucia'] ?? HOLIDAYS.nacional).split(' '), ...(place.local ?? MALAGA)])]
  .filter(d => d.startsWith(year + '-')).sort().map(date => ({ date, name: holidayName(date, place) }));

// holidayManual: el usuario cambió las casillas a mano, así que manda lo que dejó.
export const withHolidays = (day, place) => day.holidayManual ? day
  : { ...day, holiday: !!day.holiday || isHoliday(day.date, place), holidayNext: !!day.holidayNext || isHoliday(nextDate(day.date), place) };
