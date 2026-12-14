import { HOLIDAYS } from './holidays-data.js';

export const REGIONS = [['nacional', 'Solo festivos nacionales'], ['andalucia', 'Andalucía'], ['aragon', 'Aragón'], ['asturias', 'Asturias'], ['baleares', 'Illes Balears'], ['canarias', 'Canarias'], ['cantabria', 'Cantabria'], ['castillalamancha', 'Castilla-La Mancha'], ['castillayleon', 'Castilla y León'], ['cataluna', 'Cataluña'], ['valencia', 'Comunitat Valenciana'], ['extremadura', 'Extremadura'], ['galicia', 'Galicia'], ['rioja', 'La Rioja'], ['madrid', 'Comunidad de Madrid'], ['murcia', 'Región de Murcia'], ['navarra', 'Navarra'], ['paisvasco', 'País Vasco'], ['ceuta', 'Ceuta'], ['melilla', 'Melilla']];

// Locales de Málaga capital (según cuestioneslaborales.es; BOJA sin leer).
export const MALAGA = ['2026-08-19', '2026-09-08', '2027-08-19', '2027-09-08'];

// place = { region, local }: sin elegir, Andalucía y Málaga capital.
export const isHoliday = (date, { region = 'andalucia', local = MALAGA } = {}) =>
  (HOLIDAYS[region] ?? HOLIDAYS.nacional).includes(date) || local.includes(date);

const nextDate = date => new Date(Date.parse(date + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);

// holidayManual: el usuario cambió las casillas a mano, así que manda lo que dejó.
export const withHolidays = (day, place) => day.holidayManual ? day
  : { ...day, holiday: !!day.holiday || isHoliday(day.date, place), holidayNext: !!day.holidayNext || isHoliday(nextDate(day.date), place) };
