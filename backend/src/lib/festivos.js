// Festivos de Colombia (Ley 51 de 1983, "Ley Emiliani"): fijos, trasladables al lunes siguiente y los que
// dependen de la Semana Santa. Las fechas van como Date en UTC a las 0:00 (solo el día).
const DIA = 86400000;
const utc = (a, m, d) => new Date(Date.UTC(a, m, d));
const clave = (d) => d.toISOString().slice(0, 10);
const alLunes = (d) => new Date(d.getTime() + ((8 - d.getUTCDay()) % 7) * DIA); // si no es lunes, el lunes siguiente

// Domingo de Pascua (algoritmo de Meeus/Jones/Butcher)
function pascua(a) {
  const b = a % 19, c = Math.floor(a / 100), d = a % 100, e = Math.floor(c / 4), f = c % 4, g = Math.floor((c + 8) / 25);
  const h = Math.floor((c - g + 1) / 3), i = (19 * b + c - e - h + 15) % 30, k = Math.floor(d / 4), l = d % 4;
  const m = (32 + 2 * f + 2 * k - i - l) % 7, n = Math.floor((b + 11 * i + 22 * m) / 451);
  const mes = Math.floor((i + m - 7 * n + 114) / 31), dia = ((i + m - 7 * n + 114) % 31) + 1;
  return utc(a, mes - 1, dia);
}

const cache = new Map();
export function festivosDe(anio) {
  if (cache.has(anio)) return cache.get(anio);
  const p = pascua(anio);
  const mas = (n) => new Date(p.getTime() + n * DIA);
  const dias = [
    utc(anio, 0, 1), utc(anio, 4, 1), utc(anio, 6, 20), utc(anio, 7, 7), utc(anio, 11, 8), utc(anio, 11, 25), // fijos
    mas(-3), mas(-2), // Jueves y Viernes Santo
    ...[utc(anio, 0, 6), utc(anio, 2, 19), utc(anio, 5, 29), utc(anio, 7, 15), utc(anio, 9, 12), utc(anio, 10, 1), utc(anio, 10, 11)].map(alLunes),
    alLunes(mas(39)), alLunes(mas(60)), alLunes(mas(68)), // Ascensión, Corpus Christi, Sagrado Corazón
  ];
  const r = new Set(dias.map(clave));
  cache.set(anio, r);
  return r;
}
export const esFestivo = (d) => festivosDe(d.getUTCFullYear()).has(clave(d));

// Día de la revisión de celulares de una semana: el lunes, o el martes si el lunes es festivo.
// "lunes" es el lunes de esa semana (0:00 UTC).
export const diaRevision = (lunes) => (esFestivo(lunes) ? new Date(lunes.getTime() + DIA) : lunes);

// La revisión en la que entra algo enviado en una fecha: lo enviado hasta el domingo 11:59 p. m. (Colombia)
// entra en la revisión del lunes siguiente (o martes, si ese lunes es festivo).
export function revisionDe(fechaEnvio) {
  const col = new Date(fechaEnvio.getTime() - 5 * 3600000); // hora de Colombia
  const dia = utc(col.getUTCFullYear(), col.getUTCMonth(), col.getUTCDate());
  const lunesSiguiente = new Date(dia.getTime() + (7 - ((dia.getUTCDay() + 6) % 7)) * DIA);
  return diaRevision(lunesSiguiente);
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export const nombreRevision = (d) => `Revisión del ${d.getUTCDay() === 2 ? "martes" : "lunes"} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]} de ${d.getUTCFullYear()}${d.getUTCDay() === 2 ? " (lunes festivo)" : ""}`;
