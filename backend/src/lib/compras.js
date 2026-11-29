// Corte mensual de las solicitudes de compra (otros activos): entra lo registrado hasta
// el día 15 a las 11:59 p. m. (Colombia); si el 15 cae en fin de semana, hasta el lunes siguiente.
// Los festivos no se tienen en cuenta.
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const COLOMBIA = 5 * 3600000; // Colombia = UTC-5, sin horario de verano

// Cierre del mes (año, mes 0-11): 23:59:59.999 de Colombia del día de corte, en UTC
export function cierreDelMes(anio, mes) {
  const dia15 = new Date(Date.UTC(anio, mes, 15));
  const extra = { 6: 2, 0: 1 }[dia15.getUTCDay()] ?? 0; // sábado → lunes 17; domingo → lunes 16
  return new Date(Date.UTC(anio, mes, 15 + extra + 1) + COLOMBIA - 1);
}

// Corte al que pertenece un instante: el primer cierre igual o posterior
export function corteDe(fecha = new Date()) {
  const local = new Date(fecha.getTime() - COLOMBIA);
  let anio = local.getUTCFullYear();
  let mes = local.getUTCMonth();
  if (fecha > cierreDelMes(anio, mes)) [anio, mes] = mes === 11 ? [anio + 1, 0] : [anio, mes + 1];
  const cierre = cierreDelMes(anio, mes);
  const [pa, pm] = mes === 0 ? [anio - 1, 11] : [anio, mes - 1];
  return { nombre: `Compra de ${MESES[mes]} ${anio}`, inicio: new Date(cierreDelMes(pa, pm).getTime() + 1), cierre };
}

