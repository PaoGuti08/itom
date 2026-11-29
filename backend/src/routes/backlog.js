import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requiereSesion, requiereRol } from "../lib/auth.js";

// Backlog de la mesa de ayuda (indicadores del Portal de Informes, RF15).
// El gestor sube el reporte de casos que descarga de la mesa de ayuda (uno por semana); ITOM guarda solo
// las columnas que necesitan los indicadores y calcula, por coordinador y asistente, los casos abiertos,
// los pendientes por repuesto, el backlog, los asignados, los cerrados y el tiempo de cierre.
const router = Router();
router.use(requiereSesion);

// Estados de la mesa de ayuda: cuáles son backlog, cuáles cerrados y cuáles no cuentan
const normal = (t) => String(t ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
export function grupoEstado(estado) {
  const e = normal(estado);
  if (e.includes("repuesto")) return "repuesto";
  if (e === "cerrado" || e === "solucionado") return "cerrado";
  if (e === "cancelado" || e === "anulado") return "cancelado";
  return "abierto"; // registrado, en proceso, suspendido, reabierto, devuelto...
}

// Fecha y hora del reporte ("2026-11-01T06:48:15", "2026-11-01 06:48" o "01/11/2026 06:48").
// Se guarda la hora de Colombia tal como viene (sin zona), igual que las demás fechas de ITOM.
function fechaHora(v) {
  if (!v) return null;
  const t = String(v).trim();
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(t);
  const iso = /^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}(:\d{2})?)?$/.test(t) ? `${t.replace(" ", "T").slice(0, 19)}${t.length === 10 ? "T00:00:00" : ""}Z` : t;
  const d = m ? new Date(Date.UTC(+m[3], +m[2] - 1, +m[1], +(m[4] ?? 0), +(m[5] ?? 0))) : new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}
const texto = (v, max) => (v == null || String(v).trim() === "" ? null : String(v).trim().slice(0, max));
const sla = (v) => {
  const t = normal(v);
  return t === "cumple" ? true : t === "no cumple" ? false : null;
};

// Revisa las filas y arma los casos; las filas con errores se devuelven aparte
function analizar(filas) {
  const casos = [];
  const errores = [];
  const vistos = new Set();
  for (const f of filas) {
    const numero = texto(f.numero, 20)?.toUpperCase();
    const especialista = texto(f.especialista, 120);
    const registro = fechaHora(f.fechaRegistro);
    const falta = [!numero && "número de caso", !especialista && "especialista", !f.estado && "estado", !registro && "fecha de registro"].filter(Boolean);
    if (falta.length) { errores.push({ fila: f.fila, error: `Falta ${falta.join(", ")}` }); continue; }
    if (vistos.has(numero)) { errores.push({ fila: f.fila, error: `El caso ${numero} está repetido` }); continue; }
    vistos.add(numero);
    casos.push({
      numero, tipo: texto(f.tipo, 30), estado: texto(f.estado, 40), especialista, coordinador: texto(f.coordinador, 120),
      proveedor: texto(f.proveedor, 40), servicio: texto(f.servicio, 60), fechaRegistro: registro,
      fechaSolucion: fechaHora(f.fechaSolucion) ?? fechaHora(f.fechaCierre), cumpleSla: sla(f.cumpleSla),
    });
  }
  return { casos, errores };
}

// Si el reporte no trae la columna Coordinador, se toma el que tuvo el especialista en el último corte
async function completarCoordinador(casos) {
  const sin = [...new Set(casos.filter((c) => !c.coordinador).map((c) => c.especialista))];
  if (!sin.length) return;
  const previos = await prisma.casoBacklog.findMany({
    where: { especialista: { in: sin }, coordinador: { not: null } },
    orderBy: { corte: { fecha: "desc" } }, distinct: ["especialista"], select: { especialista: true, coordinador: true },
  });
  const de = new Map(previos.map((p) => [p.especialista, p.coordinador]));
  for (const c of casos) if (!c.coordinador) c.coordinador = de.get(c.especialista) ?? null;
}

// POST /api/backlog/cortes { fecha, archivo, filas }  (si ya hay un reporte de esa fecha, se reemplaza)
router.post("/cortes", requiereRol("gestor"), async (req, res) => {
  const { fecha, archivo, filas } = req.body;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha ?? "")) return res.status(400).json({ error: "Indique la fecha de corte del reporte" });
  const dia = new Date(`${fecha}T00:00:00Z`);
  const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
  if (Number.isNaN(dia.getTime()) || fecha > hoy) return res.status(400).json({ error: "La fecha de corte no es válida o es futura" });
  if (!Array.isArray(filas) || filas.length === 0) return res.status(400).json({ error: "El archivo no tiene casos" });
  if (filas.length > 20000) return res.status(400).json({ error: "El archivo tiene demasiadas filas (máximo 20.000)" });

  const { casos, errores } = analizar(filas);
  if (errores.length) return res.status(400).json({ error: `Hay ${errores.length} fila(s) con errores; corrija el archivo`, errores: errores.slice(0, 50) });
  await completarCoordinador(casos);

  const corte = await prisma.$transaction(async (tx) => {
    await tx.corteBacklog.deleteMany({ where: { fecha: dia } });
    const c = await tx.corteBacklog.create({ data: { fecha: dia, archivo: texto(archivo, 255) ?? "reporte.xlsx", usuarioId: req.usuario.sub } });
    await tx.casoBacklog.createMany({ data: casos.map((x) => ({ ...x, corteId: c.id })) });
    return c;
  }, { timeout: 60000 });
  const grupos = casos.reduce((g, c) => ({ ...g, [grupoEstado(c.estado)]: (g[grupoEstado(c.estado)] ?? 0) + 1 }), {});
  res.status(201).json({
    id: corte.id, fecha, casos: casos.length,
    abiertos: grupos.abierto ?? 0, porRepuesto: grupos.repuesto ?? 0, cerrados: grupos.cerrado ?? 0,
    sinCoordinador: casos.filter((c) => !c.coordinador).length,
  });
});

// GET /api/backlog/cortes  (los reportes cargados)
router.get("/cortes", requiereRol("gestor", "subgerencia", "coordinador", "invitado"), async (req, res) => {
  const cortes = await prisma.corteBacklog.findMany({ orderBy: { fecha: "desc" }, take: 60, include: { _count: { select: { casos: true } }, usuario: { select: { nombre: true } } } });
  res.json(cortes.map((c) => ({ id: c.id, fecha: c.fecha, archivo: c.archivo, casos: c._count.casos, cargadoPor: c.usuario.nombre, cargadoEn: c.creadoEn })));
});

// Indicadores del backlog para un período: el backlog es el del último reporte del período;
// asignados son los casos registrados en el período y cerrados los solucionados en el período.
export async function indicadoresBacklog(p) {
  const corte = await prisma.corteBacklog.findFirst({ where: { fecha: { gte: p.inicio, lt: p.fin } }, orderBy: { fecha: "desc" } });
  if (!corte) return { corte: null, backlog: null, abiertos: null, porRepuesto: null, asignados: null, cerrados: null, pctSolucion: null, horasCierre: null, cumpleSla: null, porAsistente: [], porCoordinador: [] };
  const casos = await prisma.casoBacklog.findMany({ where: { corteId: corte.id } });
  const enPeriodo = (d) => d && d >= p.inicio && d < p.fin;
  const filas = new Map();
  const acum = (clave, base) => {
    if (!filas.has(clave)) filas.set(clave, { ...base, abiertos: 0, porRepuesto: 0, asignados: 0, cerrados: 0, horas: [] });
    return filas.get(clave);
  };
  const total = acum("__total", {});
  for (const c of casos) {
    const g = grupoEstado(c.estado);
    if (g === "cancelado") continue;
    const coord = c.coordinador ?? "Sin coordinador";
    const destinos = [total, acum(`a|${coord}|${c.especialista}`, { coordinador: coord, asistente: c.especialista, proveedor: c.proveedor }), acum(`c|${coord}`, { coordinador: coord })];
    for (const f of destinos) {
      if (g === "abierto") f.abiertos++;
      if (g === "repuesto") f.porRepuesto++;
      if (enPeriodo(c.fechaRegistro)) f.asignados++;
      if (g === "cerrado" && enPeriodo(c.fechaSolucion)) {
        f.cerrados++;
        f.horas.push((c.fechaSolucion - c.fechaRegistro) / 3600000);
      }
    }
  }
  const cerrar = ({ horas, ...f }) => ({
    ...f, backlog: f.abiertos + f.porRepuesto,
    pctSolucion: f.asignados ? Math.round((f.cerrados / f.asignados) * 1000) / 10 : null,
    horasCierre: horas.length ? Math.round((horas.reduce((s, h) => s + h, 0) / horas.length) * 10) / 10 : null,
  });
  const lista = (pref) => [...filas.entries()].filter(([k]) => k.startsWith(pref)).map(([, f]) => cerrar(f)).sort((a, b) => b.backlog - a.backlog);
  const conSla = casos.filter((c) => c.cumpleSla !== null && grupoEstado(c.estado) === "cerrado" && enPeriodo(c.fechaSolucion));
  return {
    corte: corte.fecha,
    ...cerrar(total),
    cumpleSla: conSla.length ? Math.round((conSla.filter((c) => c.cumpleSla).length / conSla.length) * 1000) / 10 : null,
    porCoordinador: lista("c|"),
    porAsistente: lista("a|"),
  };
}

export default router;
