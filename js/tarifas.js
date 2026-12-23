// Importes brutos. 2025: BOE-A-2025-16042, anexo I. Niveles: entrada, 2..7.
export const TARIFAS = {
  2025: {
    noche: 1.61, nocheEnPerentoria: 1.61, festivo: 2.85, domingo: 2.80, madrugue: 6.43, transporte: 2.83, manutencion: 6.43,
    fraccionada: [11.34, 14.74, 17.02],
    turnos: { 2: 81.99, 3: 109.32, 4: 125.72, 5: 142.12 },
    productividad: 90, multitask: 30, supervision: 76.53, jefatura: 131.90, ftp: 98.39, irregular: 142.12,
    // salario base: bruto anual del anexo I (14 pagas), por grupo y nivel
    base: {
      tec: [28460.70, 28516.35, 29367.68, 29955.04, 30542.39, 31764.09, 33034.65],
      admin: [18632.39, 22065.51, 22728.97, 23183.55, 23638.13, 24583.65, 25567.00],
      aux: [18450.87, 21850.75, 22507.75, 22957.91, 23408.07, 24344.39, 25318.17],
    },
    extra: {
      tec: [24.94, 24.99, 25.73, 26.25, 26.76, 27.83, 28.94],
      admin: [16.33, 19.33, 19.91, 20.31, 20.71, 21.54, 22.40],
      aux: [16.17, 19.14, 19.72, 20.11, 20.51, 21.33, 22.18],
    },
    // horas complementarias especiales (tiempo parcial, art. 19)
    complementaria: {
      tec: [28.23, 28.28, 29.13, 29.71, 30.29, 31.50, 32.76],
      admin: [18.48, 21.89, 22.54, 22.99, 23.44, 24.38, 25.36],
      aux: [18.30, 21.67, 22.32, 22.77, 23.22, 24.15, 25.11],
    },
    perentoria: {
      tec: [29.09, 29.15, 30.02, 30.62, 31.22, 32.47, 33.77],
      admin: [19.05, 22.56, 23.23, 23.70, 24.16, 25.13, 26.13],
      aux: [18.86, 22.34, 23.01, 23.47, 23.93, 24.88, 25.88],
    },
  },
};

// 2026: tabla salarial 2026 (grupo aux); domingo, 2,80 con la subida del 1 % y del 3,8 % (la tabla dice 2,93).
// La tabla no trae
// técnicos ni administrativos: sus horas extra y perentorias siguen con el importe de 2025.
const t26 = structuredClone(TARIFAS[2025]);
Object.assign(t26, {
  noche: 1.69, nocheEnPerentoria: 1.69, festivo: 2.99, domingo: 2.94, madrugue: 6.74, transporte: 2.97, manutencion: 6.74,
  fraccionada: [11.88, 15.45, 17.84],
  turnos: { 2: 85.96, 3: 114.61, 4: 131.81, 5: 149.00 },
  productividad: 94.35, multitask: 31.45, supervision: 80.23, jefatura: 138.28, ftp: 103.15, irregular: 149.00,
});
t26.extra.aux = [16.95, 20.07, 20.67, 21.09, 21.50, 22.36, 23.26];
t26.perentoria.aux = [19.77, 23.42, 24.12, 24.60, 25.09, 26.09, 27.13];
t26.base.aux = [19343.52, 22907.89, 23596.68, 24068.61, 24540.55, 25522.17, 26543.06];
// sin tabla 2026 para estos grupos: 2025 con el 1 % y el 3,8 %, que reproduce la de auxiliares
for (const g of ['tec', 'admin']) t26.base[g] = t26.base[g].map(x => Math.round(Math.round(x * 101) * 1.038) / 100);
t26.complementaria.aux = [19.19, 22.72, 23.40, 23.87, 24.34, 25.31, 26.33];
// estimadas: horas de técnicos y administrativos con el 1 % y el 3,8 % sobre 2025
for (const k of ['extra', 'perentoria', 'complementaria']) for (const g of ['tec', 'admin']) t26[k][g] = t26[k][g].map(x => Math.round(x * 101 * 1.038) / 100);
TARIFAS[2026] = t26;

export function tarifaFor(year, overrides = {}) {
  const years = Object.keys(TARIFAS).map(Number).sort((a, b) => a - b);
  const found = years.filter(y => y <= year).pop() ?? years[0];
  const tarifa = { ...structuredClone(TARIFAS[found]), ...overrides[found] };
  // las correcciones a mano son números sueltos: turnos2..turnos5
  for (const n of [2, 3, 4, 5]) tarifa.turnos[n] = tarifa[`turnos${n}`] ??= tarifa.turnos[n];
  return { tarifa, year: found, fallback: found !== year };
}
