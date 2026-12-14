// Importes brutos. 2025: BOE-A-2025-16042, anexo I. Niveles: entrada, 2..7.
export const TARIFAS = {
  2025: {
    noche: 1.61, nocheEnPerentoria: 1.61, festivo: 2.85, domingo: 2.80, madrugue: 6.43, transporte: 2.83, manutencion: 6.43,
    fraccionada: [11.34, 14.74, 17.02],
    turnos: { 2: 81.99, 3: 109.32, 4: 125.72, 5: 142.12 },
    productividad: 90, multitask: 30, supervision: 76.53, jefatura: 131.90, ftp: 98.39, irregular: 142.12,
    extra: {
      tec: [24.94, 24.99, 25.73, 26.25, 26.76, 27.83, 28.94],
      admin: [16.33, 19.33, 19.91, 20.31, 20.71, 21.54, 22.40],
      aux: [16.17, 19.14, 19.72, 20.11, 20.51, 21.33, 22.18],
    },
    perentoria: {
      tec: [29.09, 29.15, 30.02, 30.62, 31.22, 32.47, 33.77],
      admin: [19.05, 22.56, 23.23, 23.70, 24.16, 25.13, 26.13],
      aux: [18.86, 22.34, 23.01, 23.47, 23.93, 24.88, 25.88],
    },
  },
};

// 2026: importes comprobados en 2026 (grupo aux, índice 4 para perentorias).
// El resto conserva el importe de 2025 hasta verlo confirmado.
const t26 = structuredClone(TARIFAS[2025]);
Object.assign(t26, { noche: 1.69, nocheEnPerentoria: 1.68, festivo: 2.99, domingo: 2.94, madrugue: 6.74, transporte: 2.97, manutencion: 6.74, supervision: 80.23, productividad: 91.29 });
Object.assign(t26.turnos, { 2: 85.96, 3: 114.61 });
t26.perentoria.aux[4] = 25.09;
TARIFAS[2026] = t26;

export function tarifaFor(year, overrides = {}) {
  const years = Object.keys(TARIFAS).map(Number).sort((a, b) => a - b);
  const found = years.filter(y => y <= year).pop() ?? years[0];
  const tarifa = { ...structuredClone(TARIFAS[found]), ...overrides[found] };
  // las correcciones a mano son números sueltos: turnos2..turnos5
  for (const n of [2, 3, 4, 5]) tarifa.turnos[n] = tarifa[`turnos${n}`] ??= tarifa.turnos[n];
  return { tarifa, year: found, fallback: found !== year };
}
