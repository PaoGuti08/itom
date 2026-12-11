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

// Indicadores del backlog para un período, como los calcula la mesa de ayuda:
// - el backlog (abiertos y por repuesto) es el del último reporte del período;
// - asignados son los casos registrados en el período y cerrados los asignados que ya están solucionados o cerrados.
// Cada reporte diario trae los casos registrados en su mes más los que siguen abiertos; por eso los asignados
// de cada mes se toman del último reporte de ese mes (dentro del período) y se suman.
const vacio = { corte: null, backlog: null, abiertos: null, porRepuesto: null, asignados: null, cerrados: null, pctSolucion: null, horasCierre: null, cumpleSla: null, porAsistente: [], porCoordinador: [] };
const mesDe = (d) => d.toISOString().slice(0, 7);

export function calcularIndicadores(ultimos, inicio, fin) {
  // ultimos: [{ corte, casos }] ordenados por fecha; el último da el backlog
  const enPeriodo = (d) => d && d >= inicio && d < fin;
  const filas = new Map();
  const acum = (clave, base) => {
    if (!filas.has(clave)) filas.set(clave, { ...base, abiertos: 0, porRepuesto: 0, asignados: 0, cerrados: 0, reabiertos: 0, horas: [], sla: [] });
    return filas.get(clave);
  };
  const total = acum("__total", {});
  const destinos = (c) => {
    const coord = c.coordinador ?? "Sin coordinador";
    return [total, acum(`a|${coord}|${c.especialista}`, { coordinador: coord, asistente: c.especialista, proveedor: c.proveedor }), acum(`c|${coord}`, { coordinador: coord })];
  };
  const ultimo = ultimos[ultimos.length - 1];
  for (const c of ultimo.casos) {
    const g = grupoEstado(c.estado);
    if (g !== "abierto" && g !== "repuesto") continue;
    for (const f of destinos(c)) g === "abierto" ? f.abiertos++ : f.porRepuesto++;
  }
  for (const { corte, casos } of ultimos) {
    const mes = mesDe(corte.fecha);
    for (const c of casos) {
      if (!enPeriodo(c.fechaRegistro) || mesDe(c.fechaRegistro) !== mes) continue;
      const g = grupoEstado(c.estado);
      if (g === "cancelado") continue;
      const reabierto = (c.estado ?? "").trim().toLowerCase() === "reabierto";
      for (const f of destinos(c)) {
        f.asignados++;
        if (reabierto) f.reabiertos++;
        if (g === "cerrado") {
          f.cerrados++;
          if (c.fechaSolucion) f.horas.push(Math.max(0, (c.fechaSolucion - c.fechaRegistro) / 3600000));
          if (c.cumpleSla !== null) f.sla.push(c.cumpleSla);
        }
      }
    }
  }
  const totalCerrados = total.cerrados;
  const cerrar = ({ horas, sla, ...f }) => ({
    ...f, backlog: f.abiertos + f.porRepuesto,
    pctSolucion: f.asignados ? Math.round((f.cerrados / f.asignados) * 1000) / 10 : null,
    horasCierre: horas.length ? Math.round((horas.reduce((s, h) => s + h, 0) / horas.length) * 10) / 10 : null,
    cumpleSla: sla.length ? Math.round((sla.filter(Boolean).length / sla.length) * 1000) / 10 : null,
    aporte: totalCerrados ? Math.round((f.cerrados / totalCerrados) * 1000) / 10 : null,
  });
  const lista = (pref) => [...filas.entries()].filter(([k]) => k.startsWith(pref)).map(([, f]) => cerrar(f)).sort((a, b) => b.backlog - a.backlog);
  const { aporte, ...t } = cerrar(total);
  return { corte: ultimo.corte.fecha, ...t, porCoordinador: lista("c|"), porAsistente: lista("a|") };
}

// Último reporte de cada mes dentro del período, con sus casos
async function ultimosPorMes(inicio, fin) {
  const cortes = await prisma.corteBacklog.findMany({ where: { fecha: { gte: inicio, lt: fin } }, orderBy: { fecha: "asc" } });
  const porMes = new Map();
  for (const c of cortes) porMes.set(mesDe(c.fecha), c);
  const elegidos = [...porMes.values()];
  const casos = await prisma.casoBacklog.findMany({ where: { corteId: { in: elegidos.map((c) => c.id) } } });
  return elegidos.map((corte) => ({ corte, casos: casos.filter((c) => c.corteId === corte.id) }));
}

export async function indicadoresBacklog(p) {
  const ultimos = await ultimosPorMes(p.inicio, p.fin);
  return ultimos.length ? calcularIndicadores(ultimos, p.inicio, p.fin) : vacio;
}

// ---------- Módulo Backlog: el reporte de un día, como el libro de casos de la mesa de ayuda ----------
const DIA = 86400000;
const dia = (d) => d.toISOString().slice(0, 10);

// GET /api/backlog/resumen?fecha=AAAA-MM-DD  (el reporte de ese día o el último anterior)
router.get("/resumen", requiereRol("gestor", "subgerencia", "coordinador"), async (req, res) => {
  const pedido = /^\d{4}-\d{2}-\d{2}$/.test(req.query.fecha ?? "") ? new Date(`${req.query.fecha}T00:00:00Z`) : null;
  const corte = await prisma.corteBacklog.findFirst({ where: pedido ? { fecha: { lte: pedido } } : {}, orderBy: { fecha: "desc" } });
  const fechas = (await prisma.corteBacklog.findMany({ select: { fecha: true }, orderBy: { fecha: "desc" } })).map((c) => dia(c.fecha));
  if (!corte) return res.json({ corte: null, fechas });
  const casos = await prisma.casoBacklog.findMany({ where: { corteId: corte.id } });
  const inicioMes = new Date(Date.UTC(corte.fecha.getUTCFullYear(), corte.fecha.getUTCMonth(), 1));
  const finMes = new Date(Date.UTC(corte.fecha.getUTCFullYear(), corte.fecha.getUTCMonth() + 1, 1));
  const mes = calcularIndicadores([{ corte, casos }], inicioMes, finMes);

  // Mes anterior completo (último reporte de ese mes)
  const inicioAnt = new Date(Date.UTC(corte.fecha.getUTCFullYear(), corte.fecha.getUTCMonth() - 1, 1));
  const anteriores = await ultimosPorMes(inicioAnt, inicioMes);
  const anterior = anteriores.length ? calcularIndicadores(anteriores, inicioAnt, inicioMes) : null;

  // Backlog por estado (coordinador > asistente)
  const estados = new Set();
  const porEstado = new Map();
  for (const c of casos) {
    const g = grupoEstado(c.estado);
    if (g !== "abierto" && g !== "repuesto") continue;
    estados.add(c.estado);
    const coord = c.coordinador ?? "Sin coordinador";
    if (!porEstado.has(coord)) porEstado.set(coord, { coordinador: coord, estados: {}, total: 0, asistentes: new Map() });
    const k = porEstado.get(coord);
    if (!k.asistentes.has(c.especialista)) k.asistentes.set(c.especialista, { asistente: c.especialista, estados: {}, total: 0 });
    const a = k.asistentes.get(c.especialista);
    for (const x of [k, a]) { x.estados[c.estado] = (x.estados[c.estado] ?? 0) + 1; x.total++; }
  }
  const backlogPorEstado = [...porEstado.values()].sort((a, b) => b.total - a.total)
    .map((k) => ({ ...k, asistentes: [...k.asistentes.values()].sort((a, b) => b.total - a.total) }));

  // Casos asignados por día del mes y por semana (1-7, 8-14, 15-21, 22-28, 29-fin)
  const dias = [];
  for (let t = inicioMes.getTime(); t <= corte.fecha.getTime(); t += DIA) dias.push(dia(new Date(t)));
  const delMes = casos.filter((c) => c.fechaRegistro >= inicioMes && c.fechaRegistro < finMes && grupoEstado(c.estado) !== "cancelado");
  const porDia = new Map();
  for (const c of delMes) {
    if (!porDia.has(c.especialista)) porDia.set(c.especialista, { asistente: c.especialista, coordinador: c.coordinador ?? "Sin coordinador", dias: {}, total: 0 });
    const f = porDia.get(c.especialista); const d = dia(c.fechaRegistro);
    f.dias[d] = (f.dias[d] ?? 0) + 1; f.total++;
  }
  const ultimoDia = new Date(finMes.getTime() - DIA).getUTCDate();
  const semanas = [[1, 7], [8, 14], [15, 21], [22, 28], [29, ultimoDia]].map(([a, b]) => ({ nombre: `Semana ${a}-${b}`, desde: a, hasta: b }));
  const porSemana = new Map();
  for (const c of delMes) {
    const k = c.especialista;
    if (!porSemana.has(k)) porSemana.set(k, { asistente: k, coordinador: c.coordinador ?? "Sin coordinador", semanas: semanas.map(() => ({ asignados: 0, cerrados: 0, horas: [] })) });
    const s = porSemana.get(k).semanas[semanas.findIndex((w) => c.fechaRegistro.getUTCDate() <= w.hasta)];
    s.asignados++;
    if (grupoEstado(c.estado) === "cerrado") { s.cerrados++; if (c.fechaSolucion) s.horas.push((c.fechaSolucion - c.fechaRegistro) / 3600000); }
  }
  const redondo = (v) => Math.round(v * 10) / 10;
  const semanal = [...porSemana.values()].map((f) => ({
    ...f, semanas: f.semanas.map(({ horas, ...s }) => ({ ...s, pctSolucion: s.asignados ? redondo((s.cerrados / s.asignados) * 100) : null, horasCierre: horas.length ? redondo(horas.reduce((a, b) => a + b, 0) / horas.length) : null })),
  })).sort((a, b) => b.semanas.reduce((s, x) => s + x.asignados, 0) - a.semanas.reduce((s, x) => s + x.asignados, 0));

  // Semana anterior (como el reporte semanal): el último reporte antes del lunes de la semana de este corte.
  // Con él se dice si cada asistente "repite" en el top y cómo estaba el backlog de cada coordinador.
  const lunes = new Date(corte.fecha.getTime() - ((corte.fecha.getUTCDay() + 6) % 7) * DIA);
  const hace = await prisma.corteBacklog.findFirst({ where: { fecha: { lt: lunes } }, orderBy: { fecha: "desc" } });
  let semanaAnterior = null;
  if (hace) {
    const previos = await prisma.casoBacklog.findMany({ where: { corteId: hace.id } });
    const ini = new Date(Date.UTC(hace.fecha.getUTCFullYear(), hace.fecha.getUTCMonth(), 1));
    const fn = new Date(Date.UTC(hace.fecha.getUTCFullYear(), hace.fecha.getUTCMonth() + 1, 1));
    semanaAnterior = { fecha: dia(hace.fecha), ...calcularIndicadores([{ corte: hace, casos: previos }], ini, fn) };
  }
  const topB = (ind) => ind.porAsistente.filter((a) => a.backlog > 0).sort((a, b) => b.backlog - a.backlog).slice(0, 10);
  const topS = (ind) => ind.porAsistente.filter((a) => a.cerrados > 0).sort((a, b) => b.cerrados - a.cerrados || b.pctSolucion - a.pctSolucion).slice(0, 10);
  const puestos = (lista) => new Map(lista.map((a, i) => [a.asistente, i + 1]));
  const antesB = semanaAnterior ? puestos(topB(semanaAnterior)) : new Map();
  const antesS = semanaAnterior ? puestos(topS(semanaAnterior)) : new Map();
  const topBacklog = topB(mes).map((a, i) => ({ ...a, puesto: i + 1, puestoAntes: antesB.get(a.asistente) ?? null }));
  const topSolucion = topS(mes).map((a, i) => ({ ...a, puesto: i + 1, puestoAntes: antesS.get(a.asistente) ?? null }));
  // Backlog nacional: abiertos sin pendientes por repuesto, por coordinador, semana anterior vs. actual
  const backlogNacional = mes.porCoordinador.map((c) => ({
    coordinador: c.coordinador, actual: c.abiertos,
    anterior: semanaAnterior ? (semanaAnterior.porCoordinador.find((x) => x.coordinador === c.coordinador)?.abiertos ?? 0) : null,
  })).sort((a, b) => b.actual - a.actual);

  // Backlog por asistente y mes de registro
  const meses = new Set();
  const porMes = new Map();
  for (const c of casos) {
    const g = grupoEstado(c.estado);
    if (g !== "abierto" && g !== "repuesto") continue;
    const m = c.fechaRegistro.toISOString().slice(0, 7);
    meses.add(m);
    if (!porMes.has(c.especialista)) porMes.set(c.especialista, { asistente: c.especialista, coordinador: c.coordinador ?? "Sin coordinador", meses: {}, total: 0 });
    const f = porMes.get(c.especialista);
    f.meses[m] = (f.meses[m] ?? 0) + 1; f.total++;
  }

  // Desempeño por proveedor (equipo propio, tercerizados y WMS)
  const proveedores = new Map();
  for (const a of mes.porAsistente) {
    const k = a.proveedor ?? "Sin proveedor";
    if (!proveedores.has(k)) proveedores.set(k, { proveedor: k, asistentes: 0, backlog: 0, asignados: 0, cerrados: 0 });
    const f = proveedores.get(k); f.asistentes++; f.backlog += a.backlog; f.asignados += a.asignados; f.cerrados += a.cerrados;
  }
  const porProveedor = [...proveedores.values()].map((f) => ({ ...f, pctSolucion: f.asignados ? redondo((f.cerrados / f.asignados) * 100) : null })).sort((a, b) => b.asignados - a.asignados);

  res.json({
    corte: { fecha: dia(corte.fecha), archivo: corte.archivo, casos: casos.length },
    fechas, mes: { nombre: inicioMes.toISOString().slice(0, 7), ...mes }, anterior,
    estados: [...estados].sort(), backlogPorEstado, dias, porDia: [...porDia.values()].sort((a, b) => b.total - a.total),
    semanas, porSemana: semanal, topBacklog, topSolucion, porProveedor,
    semanaAnterior: semanaAnterior && { fecha: semanaAnterior.fecha }, backlogNacional,
    mesesRegistro: [...meses].sort(), porMesRegistro: [...porMes.values()].sort((a, b) => b.total - a.total),
  });
});

// GET /api/backlog/casos?fecha=AAAA-MM-DD&grupo=abierto|repuesto|cerrado&q=texto  (casos de un reporte, máximo 300)
router.get("/casos", requiereRol("gestor", "subgerencia", "coordinador"), async (req, res) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(req.query.fecha ?? "")) return res.status(400).json({ error: "Indique la fecha del reporte" });
  const corte = await prisma.corteBacklog.findUnique({ where: { fecha: new Date(`${req.query.fecha}T00:00:00Z`) } });
  if (!corte) return res.status(404).json({ error: "No hay reporte de esa fecha" });
  const q = normal(req.query.q);
  const casos = (await prisma.casoBacklog.findMany({ where: { corteId: corte.id }, orderBy: { fechaRegistro: "desc" } }))
    .filter((c) => {
      const g = grupoEstado(c.estado);
      if (req.query.grupo === "backlog") return g === "abierto" || g === "repuesto";
      if (req.query.grupo === "mes") return c.fechaRegistro.toISOString().slice(0, 7) === req.query.fecha.slice(0, 7);
      if (req.query.estado) return c.estado === req.query.estado;
      return !req.query.grupo || g === req.query.grupo;
    })
    .filter((c) => !q || [c.numero, c.especialista, c.coordinador, c.servicio, c.estado].some((v) => normal(v).includes(q)));
  res.json({ total: casos.length, casos: casos.slice(0, Math.min(5000, Number(req.query.limite) || 300)) });
});

export default router;
