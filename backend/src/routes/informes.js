import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requiereSesion, requiereRol } from "../lib/auth.js";
import { regionalesPermitidas } from "../lib/alcance.js";
import { coordinadoresPorRegional } from "../lib/informe.js";
import { indicadoresBacklog } from "./backlog.js";

// CU12 Generar informes (RF15, RF16, RF17): Portal de Informes por período.
// Para la semana, el mes o el año elegidos calcula los informes de POS, Conectividad, Compras y Activos,
// y el consolidado de Operaciones TI con cada indicador frente al período anterior.
// Todo sale de los datos de ITOM, salvo el backlog, que se calcula con el reporte semanal de la mesa de ayuda.
const router = Router();
router.use(requiereSesion, requiereRol("gestor", "subgerencia", "coordinador", "invitado"));

const DIA = 86400000;
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
const prom = (xs) => (xs.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10 : null);
const dia = (d) => d.toISOString().slice(0, 10);
const hoyColombia = () => new Date(new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" }) + "T00:00:00Z");

// Período que contiene la fecha: semana (lunes a domingo), mes o año. Fechas en UTC sin hora, como las de la base.
export function periodo(tipo, fecha) {
  const f = new Date(Date.UTC(fecha.getUTCFullYear(), fecha.getUTCMonth(), fecha.getUTCDate()));
  if (tipo === "semanal") {
    const inicio = new Date(f.getTime() - ((f.getUTCDay() + 6) % 7) * DIA);
    const fin = new Date(inicio.getTime() + 7 * DIA);
    const ult = new Date(fin.getTime() - DIA);
    const mes = (x) => MESES[x.getUTCMonth()];
    const desde = inicio.getUTCMonth() === ult.getUTCMonth() ? `${inicio.getUTCDate()}` : `${inicio.getUTCDate()} de ${mes(inicio)}`;
    return { tipo, inicio, fin, nombre: `Semana del ${desde} al ${ult.getUTCDate()} de ${mes(ult)} de ${ult.getUTCFullYear()}` };
  }
  if (tipo === "mensual") {
    const inicio = new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth(), 1));
    const fin = new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth() + 1, 1));
    return { tipo, inicio, fin, nombre: `${MESES[f.getUTCMonth()][0].toUpperCase()}${MESES[f.getUTCMonth()].slice(1)} ${f.getUTCFullYear()}` };
  }
  const inicio = new Date(Date.UTC(f.getUTCFullYear(), 0, 1));
  return { tipo: "anual", inicio, fin: new Date(Date.UTC(f.getUTCFullYear() + 1, 0, 1)), nombre: `Año ${f.getUTCFullYear()}` };
}
// El período anterior del mismo tipo
export const anterior = (p) => periodo(p.tipo, new Date(p.inicio.getTime() - DIA));

// Días hábiles (lunes a viernes) entre dos fechas: cuenta desde el día siguiente a "desde" hasta "hasta"
export function diasHabiles(desde, hasta) {
  if (hasta <= desde) return 0;
  let n = 0;
  for (let t = desde.getTime() + DIA; t <= hasta.getTime(); t += DIA) {
    const d = new Date(t).getUTCDay();
    if (d !== 0 && d !== 6) n++;
  }
  return n;
}

// ---------- POS ----------
async function pos(p, ids) {
  // RN04: las tiendas cerradas no cuentan
  const tiendas = { estado: { not: "CE" }, centro: { regionalId: { in: ids } } };
  const { _sum } = await prisma.tienda.aggregate({ where: tiendas, _sum: { puestosPos: true } });
  const puestos = _sum.puestosPos ?? 0;
  // Los cortes tienen hora: el período va de medianoche a medianoche en Colombia (UTC-5)
  const col = (d) => new Date(d.getTime() + 5 * 3600000);
  const cortes = await prisma.cortePos.findMany({ where: { fechaHora: { gte: col(p.inicio), lt: col(p.fin) } }, orderBy: { fechaHora: "asc" }, select: { id: true, fechaHora: true } });
  const ultimo = cortes.at(-1);
  if (!ultimo) return { puestos, cortes: 0, ultimoCorte: null, inoperativas: null, disponibilidad: null, reportados: 0, solucionados: 0, tasaSolucion: null, porCoordinador: [] };

  const detalles = await prisma.detalleCorte.findMany({
    where: { corteId: { in: cortes.map((c) => c.id) }, novedad: { tienda: tiendas } },
    select: { corteId: true, novedadId: true, clasificacion: true, novedad: { select: { recuperadaCorteId: true, tienda: { select: { centro: { select: { regionalId: true } } } } } } },
  });
  const enCorte = new Set(cortes.map((c) => c.id));
  const reportadas = new Map();
  for (const d of detalles) reportadas.set(d.novedadId, d.novedad);
  const solucionada = (n) => n.recuperadaCorteId !== null && enCorte.has(n.recuperadaCorteId);
  const inoperativas = detalles.filter((d) => d.corteId === ultimo.id && d.clasificacion !== "recuperado");

  const coordinadorDe = await coordinadoresPorRegional(ids);
  const grupos = new Map();
  const grupo = (regionalId) => {
    const c = coordinadorDe(regionalId);
    if (!grupos.has(c)) grupos.set(c, { coordinador: c, reportados: 0, solucionados: 0, inoperativas: 0 });
    return grupos.get(c);
  };
  for (const n of reportadas.values()) {
    const g = grupo(n.tienda.centro.regionalId);
    g.reportados++;
    if (solucionada(n)) g.solucionados++;
  }
  for (const d of inoperativas) grupo(d.novedad.tienda.centro.regionalId).inoperativas++;

  const solucionados = [...reportadas.values()].filter(solucionada).length;
  return {
    puestos, cortes: cortes.length, ultimoCorte: ultimo.fechaHora,
    inoperativas: inoperativas.length,
    disponibilidad: puestos ? Math.round((1 - inoperativas.length / puestos) * 1000) / 10 : null,
    reportados: reportadas.size, solucionados, tasaSolucion: pct(solucionados, reportadas.size),
    porCoordinador: [...grupos.values()].map((g) => ({ ...g, tasaSolucion: pct(g.solucionados, g.reportados) })).sort((a, b) => b.reportados - a.reportados),
  };
}

// ---------- Conectividad ----------
async function conectividad(p, ids) {
  const enAlcance = { centro: { regionalId: { in: ids } } };
  // Aperturas del período y si la tienda abrió con su canal ya instalado
  const aperturas = await prisma.tienda.findMany({
    where: { ...enAlcance, fechaApertura: { gte: p.inicio, lt: p.fin } },
    select: { codigoTienda: true, nombre: true, fechaApertura: true, centro: { select: { regional: { select: { abreviacion: true } } } },
      servicios: { where: { estado: { not: "cancelado" } }, select: { fechaInstalacion: true, operador: { select: { nombre: true } } } } },
    orderBy: { fechaApertura: "asc" },
  });
  const detalleAperturas = aperturas.map((t) => {
    const instalada = t.servicios.filter((s) => s.fechaInstalacion).map((s) => s.fechaInstalacion).sort((a, b) => a - b)[0] ?? null;
    return {
      tienda: t.codigoTienda, nombre: t.nombre, regional: t.centro.regional.abreviacion, apertura: t.fechaApertura,
      instalacion: instalada, conConectividad: Boolean(instalada && instalada <= t.fechaApertura),
    };
  });
  // Instalaciones del período: días hábiles desde la solicitud hasta la instalación
  const instalaciones = await prisma.servicioConectividad.findMany({
    where: { tienda: enAlcance, fechaInstalacion: { gte: p.inicio, lt: p.fin } },
    select: { fechaSolicitud: true, fechaInstalacion: true },
  });
  const dias = instalaciones.filter((s) => s.fechaSolicitud).map((s) => diasHabiles(s.fechaSolicitud, s.fechaInstalacion));
  // Casos del período
  const casos = await prisma.caso.findMany({
    where: { tienda: enAlcance, OR: [{ fechaApertura: { gte: p.inicio, lt: p.fin } }, { fechaCierre: { gte: p.inicio, lt: p.fin } }] },
    select: { fechaApertura: true, fechaCierre: true },
  });
  const abiertos = casos.filter((c) => c.fechaApertura >= p.inicio && c.fechaApertura < p.fin).length;
  const cerrados = casos.filter((c) => c.fechaCierre && c.fechaCierre >= p.inicio && c.fechaCierre < p.fin);
  const minutos = cerrados.map((c) => (c.fechaCierre - c.fechaApertura) / 60000);
  const conCanal = detalleAperturas.filter((a) => a.conConectividad).length;
  return {
    aperturas: aperturas.length, conConectividad: conCanal, pctConConectividad: pct(conCanal, aperturas.length),
    instalaciones: instalaciones.length, diasHabilesInstalacion: prom(dias),
    casosAbiertos: abiertos, casosCerrados: cerrados.length, minutosPromedio: minutos.length ? Math.round(prom(minutos)) : null,
    detalleAperturas,
  };
}

// ---------- Compras ----------
async function compras(p, ids) {
  const r = { regionalId: { in: ids } };
  const enPeriodo = { gte: p.inicio, lt: p.fin };
  const [registradas, renovacion, recibidos, entregados, actasPendientes] = await Promise.all([
    prisma.solicitud.count({ where: { ...r, fecha: enPeriodo, estado: { not: "anulada" } } }),
    prisma.solicitud.count({ where: { ...r, fecha: enPeriodo, estado: { not: "anulada" }, tipo: "renovacion_obsolescencia" } }),
    prisma.entregaSolicitud.count({ where: { solicitud: r, fechaRecepcion: enPeriodo } }),
    prisma.entregaSolicitud.count({ where: { solicitud: r, fechaEntrega: enPeriodo } }),
    prisma.entregaSolicitud.count({ where: { solicitud: r, fechaEntrega: { not: null, lt: p.fin }, actaFirmada: false } }),
  ]);
  return { registradas, renovacion, recibidos, entregados, actasPendientes };
}

// ---------- Activos ----------
async function activos(p, ids) {
  const movs = await prisma.movimiento.groupBy({
    by: ["tipo"], where: { fecha: { gte: p.inicio, lt: p.fin }, activo: { regionalId: { in: ids } } }, _count: { _all: true },
  });
  const n = (t) => movs.find((m) => m.tipo === t)?._count._all ?? 0;
  return { entradas: n("entrada"), asignaciones: n("asignacion"), traslados: n("traslado"), reparaciones: n("envio_reparacion"), retiros: n("retiro") };
}

async function calcular(p, ids) {
  const [a, b, c, d, e] = await Promise.all([pos(p, ids), conectividad(p, ids), compras(p, ids), activos(p, ids), indicadoresBacklog(p)]);
  return { pos: a, conectividad: b, compras: c, activos: d, backlog: e };
}

// Consolidado Operaciones TI: cada indicador con el período actual, el anterior y si subir es mejor
function consolidado(x, y) {
  const fila = (area, indicador, campo, unidad, meta, mejor) => {
    const [g, k] = campo.split(".");
    const actual = x[g][k];
    const ant = y[g][k];
    return { area, indicador, actual, anterior: ant, variacion: actual == null || ant == null ? null : Math.round((actual - ant) * 10) / 10, unidad, meta, mejor };
  };
  return [
    fila("POS", "Disponibilidad POS", "pos.disponibilidad", "%", "≥ 98 %", "sube"),
    fila("POS", "POS inoperativas al cierre", "pos.inoperativas", "POS", null, "baja"),
    fila("POS", "Tasa de solución POS", "pos.tasaSolucion", "%", null, "sube"),
    fila("Conectividad", "Aperturas con conectividad instalada", "conectividad.pctConConectividad", "%", "100 %", "sube"),
    fila("Conectividad", "Días hábiles de instalación (promedio)", "conectividad.diasHabilesInstalacion", "días", null, "baja"),
    fila("Conectividad", "Casos reportados al operador", "conectividad.casosAbiertos", "casos", null, "baja"),
    fila("Conectividad", "Tiempo promedio de caída", "conectividad.minutosPromedio", "min", "≤ 129,6 min al mes por servicio", "baja"),
    fila("Backlog", "Backlog al corte", "backlog.backlog", "casos", null, "baja"),
    fila("Backlog", "Casos pendientes por repuesto", "backlog.porRepuesto", "casos", null, "baja"),
    fila("Backlog", "Casos solucionados frente a asignados", "backlog.pctSolucion", "%", "≥ 90 %", "sube"),
    fila("Backlog", "Tiempo promedio de cierre", "backlog.horasCierre", "h", null, "baja"),
    fila("Compras", "Solicitudes registradas", "compras.registradas", "solicitudes", null, null),
    fila("Compras", "Solicitudes de renovación por obsolescencia", "compras.renovacion", "solicitudes", null, null),
    fila("Compras", "Equipos entregados", "compras.entregados", "equipos", null, "sube"),
    fila("Compras", "Actas de entrega pendientes", "compras.actasPendientes", "actas", "0", "baja"),
    fila("Activos", "Entradas registradas", "activos.entradas", "movimientos", null, null),
    fila("Activos", "Asignaciones", "activos.asignaciones", "movimientos", null, null),
    fila("Activos", "Retiros", "activos.retiros", "movimientos", null, null),
  ];
}

// GET /api/informes?tipo=semanal|mensual|anual&fecha=AAAA-MM-DD
router.get("/", async (req, res) => {
  const tipo = req.query.tipo ?? "mensual";
  if (!["semanal", "mensual", "anual"].includes(tipo)) return res.status(400).json({ error: "Tipo de informe no válido: use semanal, mensual o anual" });
  let fecha = hoyColombia();
  if (req.query.fecha) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(req.query.fecha) || Number.isNaN(new Date(req.query.fecha).getTime())) return res.status(400).json({ error: "Fecha no válida" });
    fecha = new Date(req.query.fecha);
  }
  const permitidas = await regionalesPermitidas(req.usuario.sub);
  const ids = permitidas ?? (await prisma.regional.findMany({ select: { id: true } })).map((r) => r.id);
  const p = periodo(tipo, fecha);
  const q = anterior(p);
  // Serie de los últimos 8 períodos (para las gráficas de tendencia): los 6 más antiguos se calculan aparte
  const antes = [q];
  while (antes.length < 7) antes.push(anterior(antes[antes.length - 1]));
  const [actual, previo, ...viejos] = await Promise.all([calcular(p, ids), calcular(q, ids), ...antes.slice(1).map((x) => calcular(x, ids))]);
  const corto = (x) => (x.tipo === "anual" ? String(x.inicio.getUTCFullYear())
    : x.tipo === "mensual" ? `${MESES[x.inicio.getUTCMonth()].slice(0, 3)} ${String(x.inicio.getUTCFullYear()).slice(2)}`
    : `${String(x.inicio.getUTCDate()).padStart(2, "0")}/${String(x.inicio.getUTCMonth() + 1).padStart(2, "0")}`);
  const serie = [...viejos.reverse().map((v, i) => [antes[antes.length - 1 - i], v]), [q, previo], [p, actual]].map(([x, v]) => ({
    periodo: corto(x), desde: dia(x.inicio),
    disponibilidad: v.pos.disponibilidad, tasaSolucion: v.pos.tasaSolucion, inoperativas: v.pos.inoperativas,
    backlog: v.backlog.backlog, pctSolucion: v.backlog.pctSolucion, cerrados: v.backlog.cerrados,
    aperturas: v.conectividad.aperturas, pctConConectividad: v.conectividad.pctConConectividad, casosConectividad: v.conectividad.casosAbiertos,
    registradas: v.compras.registradas, entregados: v.compras.entregados, entradas: v.activos.entradas,
  }));
  const rango = (x) => ({ tipo: x.tipo, nombre: x.nombre, desde: dia(x.inicio), hasta: dia(new Date(x.fin.getTime() - DIA)) });
  res.json({
    alcance: permitidas === null ? "Nacional" : `${ids.length} regional(es)`,
    periodo: rango(p), anterior: rango(q),
    ...actual,
    previo: { pos: previo.pos, conectividad: { ...previo.conectividad, detalleAperturas: undefined }, compras: previo.compras, activos: previo.activos, backlog: { ...previo.backlog, porAsistente: undefined } },
    serie,
    consolidado: consolidado(actual, previo),
  });
});

export default router;
