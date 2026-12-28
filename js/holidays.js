import { HOLIDAYS } from './holidays-data.js';

export const REGIONS = [['nacional', 'Solo festivos nacionales'], ['andalucia', 'Andalucía'], ['aragon', 'Aragón'], ['asturias', 'Asturias'], ['baleares', 'Illes Balears'], ['canarias', 'Canarias'], ['cantabria', 'Cantabria'], ['castillalamancha', 'Castilla-La Mancha'], ['castillayleon', 'Castilla y León'], ['cataluna', 'Cataluña'], ['valencia', 'Comunitat Valenciana'], ['extremadura', 'Extremadura'], ['galicia', 'Galicia'], ['rioja', 'La Rioja'], ['madrid', 'Comunidad de Madrid'], ['murcia', 'Región de Murcia'], ['navarra', 'Navarra'], ['paisvasco', 'País Vasco'], ['ceuta', 'Ceuta'], ['melilla', 'Melilla']];

// Festivos locales (e insulares) del municipio donde está cada aeropuerto con Azul Handling. Leídos en diciembre de 2026
// en BOJA, BOCM, DOG, BOIB, BOC, DOGV y datos abiertos de la Generalitat. Los de 2027 de Barcelona y Girona aún no están publicados allí.
export const AIRPORTS = {
  ALC: { label: 'Alicante (ALC), en Elche', region: 'valencia', local: { '2026-04-13': 'San Vicente Ferrer', '2026-12-29': 'Venida de la Virgen', '2027-04-05': 'San Vicente Ferrer', '2027-12-29': 'Venida de la Virgen' } },
  LPA: { label: 'Gran Canaria (LPA), en Ingenio', region: 'canarias', local: { '2026-02-02': 'La Candelaria', '2026-06-29': 'San Pedro', '2026-09-08': 'Virgen del Pino (isla)', '2027-02-02': 'La Candelaria', '2027-06-29': 'San Pedro', '2027-09-08': 'Virgen del Pino (isla)' } },
  IBZ: { label: 'Ibiza (IBZ), en Sant Josep', region: 'baleares', local: { '2026-04-23': 'San Jorge', '2026-08-05': 'Santa María de las Nieves', '2027-04-23': 'San Jorge', '2027-08-05': 'Santa María de las Nieves' } },
  ACE: { label: 'Lanzarote (ACE), en San Bartolomé', region: 'canarias', local: { '2026-02-17': 'Martes de Carnaval', '2026-08-24': 'San Bartolomé', '2026-09-15': 'Virgen de los Volcanes (isla)', '2027-02-09': 'Martes de Carnaval', '2027-08-24': 'San Bartolomé', '2027-09-15': 'Virgen de los Volcanes (isla)' } },
  BCN: { label: 'Barcelona (BCN), en El Prat', region: 'cataluna', local: { '2026-05-25': 'Lunes de Pascua Granada', '2026-09-28': 'Fiesta Mayor' } },
  GRO: { label: 'Girona (GRO), en Vilobí', region: 'cataluna', local: { '2026-07-20': 'Fiesta local', '2026-12-07': 'Fiesta local' } },
  MAD: { label: 'Madrid (MAD)', region: 'madrid', local: { '2026-05-15': 'San Isidro', '2026-11-09': 'La Almudena', '2027-05-15': 'San Isidro', '2027-11-09': 'La Almudena' } },
  AGP: { label: 'Málaga (AGP)', region: 'andalucia', local: { '2026-08-19': 'Incorporación a la Corona de Castilla', '2026-09-08': 'Virgen de la Victoria, patrona', '2027-08-19': 'Incorporación a la Corona de Castilla', '2027-09-08': 'Virgen de la Victoria, patrona' } },
  PMI: { label: 'Palma (PMI)', region: 'baleares', local: { '2026-01-20': 'San Sebastián', '2026-06-24': 'San Juan', '2027-01-20': 'San Sebastián', '2027-06-24': 'San Juan' } },
  SCQ: { label: 'Santiago (SCQ)', region: 'galicia', local: { '2026-02-17': 'Martes de Carnaval', '2026-05-14': 'Ascensión', '2027-05-06': 'Ascensión', '2027-08-16': 'San Roque' } },
  SVQ: { label: 'Sevilla (SVQ)', region: 'andalucia', local: { '2026-04-22': 'Feria de Abril', '2026-06-04': 'Corpus Christi', '2027-04-14': 'Feria de Abril', '2027-05-27': 'Corpus Christi' } },
  TFS: { label: 'Tenerife Sur (TFS), en Granadilla', region: 'canarias', local: { '2026-02-02': 'La Candelaria (isla)', '2026-02-17': 'Martes de Carnaval', '2026-06-13': 'San Antonio de Padua', '2027-02-02': 'La Candelaria (isla)', '2027-02-09': 'Martes de Carnaval', '2027-06-14': 'San Antonio de Padua' } },
  VLC: { label: 'Valencia (VLC), en Manises', region: 'valencia', local: { '2026-04-02': 'Jueves Santo', '2026-04-13': 'San Vicente Ferrer', '2027-04-05': 'San Vicente Ferrer', '2027-07-19': 'Santas Justa y Rufina' } },
};

export const MALAGA = Object.keys(AIRPORTS.AGP.local);

// qué aeropuerto corresponde a lo elegido; '' si se ha cambiado a mano
export const airportOf = ({ region = 'andalucia', local = MALAGA } = {}) => Object.keys(AIRPORTS).find(k =>
  AIRPORTS[k].region === region && Object.keys(AIRPORTS[k].local).sort().join() === [...local].sort().join()) ?? '';

// place = { region, local }: sin elegir, Andalucía y Málaga capital.
export const isHoliday = (date, { region = 'andalucia', local = MALAGA } = {}) =>
  (HOLIDAYS[region] ?? HOLIDAYS.nacional).includes(date) || local.includes(date);

const nextDate = date => new Date(Date.parse(date + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);

// nombres: fijos por mes y día; Semana Santa por fecha. De otras comunidades solo se nombran los nacionales.
const FIXED_NAMES = { '01-01': 'Año Nuevo', '01-06': 'Reyes', '05-01': 'Fiesta del Trabajo', '08-15': 'Asunción', '10-12': 'Fiesta Nacional',
  '11-01': 'Todos los Santos', '12-06': 'Constitución', '12-08': 'Inmaculada', '12-25': 'Navidad' };
const EASTER = { '2026-04-02': 'Jueves Santo', '2026-04-03': 'Viernes Santo', '2027-03-25': 'Jueves Santo', '2027-03-26': 'Viernes Santo', '2026-04-06': 'Lunes de Pascua', '2027-03-29': 'Lunes de Pascua' };
// fiestas propias de las comunidades con aeropuerto
const REGION_NAMES = { andalucia: { '02-28': 'Día de Andalucía' }, valencia: { '03-19': 'San José', '06-24': 'San Juan', '10-09': 'Día de la Comunitat Valenciana' },
  madrid: { '03-19': 'San José', '05-02': 'Día de la Comunidad de Madrid' }, canarias: { '05-30': 'Día de Canarias' }, baleares: { '03-01': 'Día de las Illes Balears', '12-26': 'San Esteban' },
  galicia: { '03-19': 'San José', '05-17': 'Letras Galegas', '06-24': 'San Juan', '07-25': 'Santiago Apóstol' }, cataluna: { '06-24': 'San Juan', '09-11': 'Diada', '12-26': 'Sant Esteve' } };

export function holidayName(date, { region = 'andalucia', local = MALAGA } = {}) {
  if (!isHoliday(date, { region, local })) return '';
  if (local.includes(date)) return (AIRPORTS[airportOf({ region, local })] ?? Object.values(AIRPORTS).find(a => a.region === region && a.local[date]))?.local[date] ?? 'Festivo local';
  const named = d => FIXED_NAMES[d.slice(5)] ?? REGION_NAMES[region]?.[d.slice(5)];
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
