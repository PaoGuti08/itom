import { prisma } from "./prisma.js";

export const MAX_FILAS_CORTE = 3000;
const ESTADOS = { DEFECTIVE: "Defective", OFFLINE: "Offline" };
const CERRADA = "CE"; // cerrada definitivamente: no cuenta (RN04)
const TEMPORAL = "CT"; // cerrada temporalmente: cuenta, pero con alerta (puede estar activa y sin actualizar en BCT)

// Convierte una fila del reporte de monitoreo en { host, formato, numero, codigoTienda, pos, estado }.
// El Host viene así: "13849-6A040273-10.205.158.15-NOMBRE"; el segundo pedazo es el código de la tienda.
function leerFila(f) {
  const host = String(f.host ?? "").trim();
  const codigoTienda = (host.split("-")[1] || "").trim().toUpperCase();
  const pos = Number(f.pos);
  const estado = ESTADOS[String(f.estado ?? "").trim().toUpperCase()];
  if (!codigoTienda) return { error: "El Host no trae el código de la tienda" };
  if (!Number.isInteger(pos) || pos < 1) return { error: "El número de POS no es válido" };
  if (!estado) return { error: "El Status debe ser Defective u Offline" };
  const formato = String(f.formato ?? "").trim().slice(0, 80) || null;
  const numero = String(f.numero ?? "").trim().slice(0, 20) || null;
  return { host: host.slice(0, 120), formato, numero, codigoTienda, pos, estado };
}

// Compara las filas del corte con las novedades abiertas, sin guardar nada.
// db puede ser prisma o la transacción (tx), para usar la misma revisión al guardar.
export async function analizarCorte(filas, db = prisma) {
  const errores = [];
  const noEncontradas = [];
  const leidas = [];
  for (const f of filas) {
    const r = leerFila(f);
    if (r.error) errores.push({ fila: f.fila, motivo: r.error });
    else leidas.push({ ...r, fila: f.fila });
  }

  const codigos = [...new Set(leidas.map((r) => r.codigoTienda))];
  const tiendas = await db.tienda.findMany({
    where: { codigoTienda: { in: codigos } },
    select: { id: true, codigoTienda: true, nombre: true, estado: true },
  });
  const porCodigo = new Map(tiendas.map((t) => [t.codigoTienda, t]));

  // Un POS puede venir repetido en el reporte: cuenta una sola vez
  const enCorte = new Map();
  let cerradas = 0;
  const temporales = [];
  for (const r of leidas) {
    const t = porCodigo.get(r.codigoTienda);
    if (!t) { noEncontradas.push({ fila: r.fila, host: r.host }); continue; }
    if (t.estado === CERRADA) { cerradas++; continue; }
    if (t.estado === TEMPORAL && !temporales.some((x) => x.id === t.id)) temporales.push(t);
    enCorte.set(`${t.id}|${r.pos}`, {
      tiendaId: t.id, tienda: t, pos: r.pos, estado: r.estado,
      host: r.host, formato: r.formato, numero: r.numero,
    });
  }

  const abiertas = await db.novedadPos.findMany({
    where: { abierta: true },
    select: {
      id: true, tiendaId: true, pos: true, host: true, formato: true, numero: true,
      tienda: { select: { codigoTienda: true, nombre: true } },
    },
  });
  const abiertasPorClave = new Map(abiertas.map((n) => [`${n.tiendaId}|${n.pos}`, n]));

  const nuevos = [];
  const persistentes = [];
  for (const [clave, p] of enCorte) {
    const n = abiertasPorClave.get(clave);
    // datosCambiaron: el Host, Format o Number guardados no coinciden con los del reporte
    if (n) persistentes.push({ ...p, novedadId: n.id, datosCambiaron: n.host !== p.host || n.formato !== p.formato || n.numero !== p.numero });
    else nuevos.push(p);
  }
  const recuperados = abiertas.filter((n) => !enCorte.has(`${n.tiendaId}|${n.pos}`));

  return {
    resumen: {
      filas: filas.length,
      enFalla: enCorte.size,
      nuevos: nuevos.length,
      persistentes: persistentes.length,
      recuperados: recuperados.length,
      tiendasCerradas: cerradas,
      tiendasTemporales: temporales.length,
      noEncontradas: noEncontradas.length,
      conErrores: errores.length,
    },
    errores,
    noEncontradas,
    temporales,
    nuevos,
    persistentes,
    recuperados,
  };
}

// Días en falla (RN05): desde el primer corte en que apareció
// hasta hoy (si sigue abierta) o hasta el corte en que se recuperó.
export function diasEnFalla(n) {
  const inicio = n.primerCorte.fechaHora;
  const fin = n.abierta ? new Date() : n.corteRecuperado.fechaHora;
  return Math.max(0, Math.floor((fin - inicio) / 86400000));
}