import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requiereSesion, requiereRol } from "../lib/auth.js";
import { regionalesPermitidas } from "../lib/alcance.js";

// CU07 Gestionar conectividad y casos (RF13, RF14, RN03).
// Consultan: gestor, subgerencia, coordinador, analista y Colaboración TI (cada uno con su alcance de regionales).
// Registran y actualizan: el gestor.
const router = Router();
router.use(requiereSesion, requiereRol("gestor", "subgerencia", "coordinador", "analista", "colaboracion_ti"));
const soloGestor = requiereRol("gestor");

const TIPOS_ENLACE = ["principal", "respaldo", "satelital"];
const ESTADOS_SERVICIO = ["en_instalacion", "activo", "suspendido", "cancelado"];
const MOTIVOS = ["apertura", "migracion", "traslado", "remodelacion"];
const TIPOS_CASO = ["conectividad", "mantenimiento"];
const ESTADOS_CASO = ["abierto", "en_validacion_operador", "escalado", "visita_programada", "pendiente_tienda", "solucionado_por_validar", "cerrado"];
// Meta de disponibilidad del operador: 99,7 % del mes (43.200 minutos), es decir, hasta 129,6 minutos caído
export const META_DISPONIBILIDAD = 0.997;
export const MINUTOS_MES = 43200;

const texto = (v, max) => (v === undefined || v === null || String(v).trim() === "" ? null : String(v).trim().slice(0, max));
// Fecha (AAAA-MM-DD) o fecha y hora; undefined = no vino, null = vacía, NaN = no válida
function fecha(v) {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? NaN : d;
}
const malaFecha = (...fs) => fs.some((f) => typeof f === "object" && f !== null && Number.isNaN(f.getTime()));
const enLista = (v, lista) => v === undefined || lista.includes(v);

const incluirTienda = { select: { codigoTienda: true, nombre: true, estado: true, centro: { select: { regional: { select: { id: true, abreviacion: true } } } } } };
const tiendaPlana = (t) => ({ codigo: t.codigoTienda, nombre: t.nombre, estado: t.estado, regional: t.centro.regional.abreviacion });

// Filtro por las regionales que el usuario puede ver y, si la pide, por una regional
async function filtroTienda(req) {
  const permitidas = await regionalesPermitidas(req.usuario.sub);
  const where = {};
  if (permitidas !== null) where.centro = { regionalId: { in: permitidas } };
  if (req.query.regional) where.centro = { ...where.centro, regional: { abreviacion: String(req.query.regional).toUpperCase().slice(0, 5) } };
  if (req.query.tienda) where.codigoTienda = String(req.query.tienda).trim().slice(0, 8);
  return where;
}

// Tienda por código (también las cerradas: allí también se cancelan servicios) dentro del alcance del usuario
async function buscarTienda(req, codigo) {
  const t = await prisma.tienda.findUnique({ where: { codigoTienda: String(codigo ?? "").trim() }, include: { centro: true } });
  if (!t) return { error: [400, "La tienda no existe"] };
  const permitidas = await regionalesPermitidas(req.usuario.sub);
  if (permitidas !== null && !permitidas.includes(t.centro.regionalId)) return { error: [403, "La tienda no está en sus regionales"] };
  return { tienda: t };
}

// ---------- Operadores ----------
router.get("/operadores", async (req, res) => {
  res.json(await prisma.operador.findMany({ orderBy: { nombre: "asc" }, select: { id: true, nombre: true } }));
});

// ---------- Servicios (RF13) ----------
const planoServicio = (s) => ({
  id: s.id, operador: s.operador.nombre, operadorId: s.operadorId, idOperador: s.idOperador,
  tienda: tiendaPlana(s.tienda), tipoEnlace: s.tipoEnlace, estado: s.estado, motivo: s.motivo, contrato: s.contrato,
  fechaSolicitud: s.fechaSolicitud, fechaInstalacion: s.fechaInstalacion, finPermanencia: s.finPermanencia,
  fechaCancelacion: s.fechaCancelacion, observaciones: s.observaciones,
});

// GET /api/conectividad/servicios?tienda=&regional=&operador=&estado=
router.get("/servicios", async (req, res) => {
  const where = { tienda: await filtroTienda(req) };
  if (req.query.operador) where.operadorId = Number(req.query.operador) || 0;
  if (req.query.estado) where.estado = ESTADOS_SERVICIO.includes(req.query.estado) ? req.query.estado : "__";
  if (where.estado === "__") return res.status(400).json({ error: "Estado no válido" });
  const lista = await prisma.servicioConectividad.findMany({
    where, include: { operador: true, tienda: incluirTienda },
    orderBy: [{ tienda: { codigoTienda: "asc" } }, { tipoEnlace: "asc" }],
  });
  res.json(lista.map(planoServicio));
});

function datosServicio(b, parcial) {
  const d = {
    operadorId: b.operadorId === undefined ? undefined : Number(b.operadorId),
    idOperador: b.idOperador === undefined ? undefined : texto(b.idOperador, 40)?.toUpperCase(),
    tipoEnlace: b.tipoEnlace, estado: b.estado, motivo: b.motivo === "" ? null : b.motivo,
    contrato: b.contrato === undefined ? undefined : texto(b.contrato, 40),
    fechaSolicitud: fecha(b.fechaSolicitud), fechaInstalacion: fecha(b.fechaInstalacion),
    finPermanencia: fecha(b.finPermanencia), fechaCancelacion: fecha(b.fechaCancelacion),
    observaciones: b.observaciones === undefined ? undefined : texto(b.observaciones, 500),
  };
  if (!parcial && !d.idOperador) return { error: "El código del servicio del operador es obligatorio" };
  if (!parcial && !d.operadorId) return { error: "Seleccione el operador" };
  if (parcial && b.idOperador !== undefined && !d.idOperador) return { error: "El código del servicio del operador es obligatorio" };
  if (!enLista(d.tipoEnlace, TIPOS_ENLACE)) return { error: "Tipo de enlace no válido" };
  if (!enLista(d.estado, ESTADOS_SERVICIO)) return { error: "Estado no válido" };
  if (!(d.motivo === undefined || d.motivo === null || MOTIVOS.includes(d.motivo))) return { error: "Motivo no válido" };
  if (malaFecha(d.fechaSolicitud, d.fechaInstalacion, d.finPermanencia, d.fechaCancelacion)) return { error: "Fecha no válida" };
  if (d.estado === "cancelado" && !d.fechaCancelacion && !parcial) d.fechaCancelacion = new Date();
  return { datos: d };
}

async function respuestaServicio(id) {
  return planoServicio(await prisma.servicioConectividad.findUnique({ where: { id }, include: { operador: true, tienda: incluirTienda } }));
}

function errorServicio(res, e) {
  if (e.code === "P2002") return res.status(409).json({ error: "Ese código de servicio ya está registrado con el operador" });
  if (e.code === "P2003") return res.status(400).json({ error: "El operador no existe" });
  throw e;
}

router.post("/servicios", soloGestor, async (req, res) => {
  const { tienda, error } = await buscarTienda(req, req.body.tienda);
  if (error) return res.status(error[0]).json({ error: error[1] });
  const r = datosServicio(req.body, false);
  if (r.error) return res.status(400).json({ error: r.error });
  try {
    const s = await prisma.servicioConectividad.create({ data: { ...r.datos, tiendaId: tienda.id } });
    res.status(201).json(await respuestaServicio(s.id));
  } catch (e) {
    errorServicio(res, e);
  }
});

router.put("/servicios/:id", soloGestor, async (req, res) => {
  const id = Number(req.params.id);
  const actual = Number.isInteger(id) && (await prisma.servicioConectividad.findUnique({ where: { id }, include: { tienda: true } }));
  if (!actual) return res.status(404).json({ error: "Servicio no encontrado" });
  const { error } = await buscarTienda(req, actual.tienda.codigoTienda);
  if (error) return res.status(error[0]).json({ error: error[1] });
  const r = datosServicio(req.body, true);
  if (r.error) return res.status(400).json({ error: r.error });
  // Al cancelar, si no dicen la fecha, se toma hoy
  if (r.datos.estado === "cancelado" && actual.estado !== "cancelado" && !r.datos.fechaCancelacion) r.datos.fechaCancelacion = new Date();
  try {
    await prisma.servicioConectividad.update({ where: { id }, data: r.datos });
    res.json(await respuestaServicio(id));
  } catch (e) {
    errorServicio(res, e);
  }
});

// ---------- Casos (RF14, RN03) ----------
// Minutos que duró la caída (o que lleva, si sigue abierto) y horas desde el último avance
export function medirCaso(c, ahora = new Date()) {
  const fin = c.fechaCierre ?? ahora;
  const minutos = Math.max(0, Math.round((fin - c.fechaApertura) / 60000));
  const desde = c.fechaUltimoAvance ?? c.fechaApertura;
  return {
    minutos,
    horasSinAvance: c.estado === "cerrado" ? null : Math.round(((ahora - desde) / 3600000) * 10) / 10,
  };
}

const planoCaso = (c) => ({
  id: c.id, ticket: c.ticket, tipo: c.tipo, tienda: tiendaPlana(c.tienda),
  servicio: c.servicio ? { id: c.servicio.id, operador: c.servicio.operador.nombre, idOperador: c.servicio.idOperador, tipoEnlace: c.servicio.tipoEnlace } : null,
  tipoFalla: c.tipoFalla, fechaApertura: c.fechaApertura, fechaReporte: c.fechaReporte, fechaCierre: c.fechaCierre,
  conmutacion: c.conmutacion, idCasoOperador: c.idCasoOperador, estado: c.estado, causaRaiz: c.causaRaiz,
  validadoTienda: c.validadoTienda, ultimoAvance: c.ultimoAvance, fechaUltimoAvance: c.fechaUltimoAvance,
  creadoPor: c.creadoPor.nombre, ...medirCaso(c),
});
const incluirCaso = { tienda: incluirTienda, servicio: { include: { operador: true } }, creadoPor: { select: { nombre: true } } };

// GET /api/conectividad/casos?abiertos=si&estado=&tienda=&regional=&tipo=
router.get("/casos", async (req, res) => {
  const where = { tienda: await filtroTienda(req) };
  if (req.query.estado) {
    if (!ESTADOS_CASO.includes(req.query.estado)) return res.status(400).json({ error: "Estado no válido" });
    where.estado = req.query.estado;
  } else if (req.query.abiertos === "si") where.estado = { not: "cerrado" };
  if (req.query.tipo) {
    if (!TIPOS_CASO.includes(req.query.tipo)) return res.status(400).json({ error: "Tipo no válido" });
    where.tipo = req.query.tipo;
  }
  const lista = await prisma.caso.findMany({ where, include: incluirCaso, orderBy: { fechaApertura: "desc" }, take: 500 });
  res.json(lista.map(planoCaso));
});

function datosCaso(b, parcial) {
  const d = {
    tipo: b.tipo, tipoFalla: b.tipoFalla === undefined ? undefined : texto(b.tipoFalla, 60),
    fechaApertura: fecha(b.fechaApertura), fechaReporte: fecha(b.fechaReporte), fechaCierre: fecha(b.fechaCierre),
    conmutacion: b.conmutacion === undefined || b.conmutacion === null || b.conmutacion === "" ? (b.conmutacion === undefined ? undefined : null) : Boolean(b.conmutacion),
    idCasoOperador: b.idCasoOperador === undefined ? undefined : texto(b.idCasoOperador, 30),
    estado: b.estado, causaRaiz: b.causaRaiz === undefined ? undefined : texto(b.causaRaiz, 60),
    validadoTienda: b.validadoTienda === undefined ? undefined : Boolean(b.validadoTienda),
  };
  if (!enLista(d.tipo, TIPOS_CASO)) return { error: "Tipo de caso no válido" };
  if (!enLista(d.estado, ESTADOS_CASO)) return { error: "Estado no válido" };
  if (malaFecha(d.fechaApertura, d.fechaReporte, d.fechaCierre)) return { error: "Fecha no válida" };
  if (!parcial && !d.fechaApertura) return { error: "Indique la fecha y hora en que empezó la falla" };
  if (parcial && b.fechaApertura !== undefined && !d.fechaApertura) return { error: "Indique la fecha y hora en que empezó la falla" };
  const ahora = Date.now() + 60000;
  if ([d.fechaApertura, d.fechaReporte, d.fechaCierre].some((f) => f && f.getTime() > ahora)) return { error: "La fecha no puede ser futura" };
  // Un caso cerrado necesita la hora en que se restableció el servicio
  if (d.estado === "cerrado" && (d.fechaCierre === null || (!parcial && !d.fechaCierre))) return { error: "Para cerrar el caso indique la fecha de restablecimiento" };
  if (d.fechaCierre && d.estado === undefined) d.estado = "cerrado";
  const avance = b.avance === undefined ? undefined : texto(b.avance, 500);
  if (avance) {
    d.ultimoAvance = avance;
    d.fechaUltimoAvance = new Date();
  }
  return { datos: d };
}

function errorCaso(res, e) {
  if (e.code === "P2002") return res.status(409).json({ error: "Ya existe un caso con ese ticket" });
  if (e.code === "23514" || /ck_caso_fechas/.test(e.message)) return res.status(400).json({ error: "La fecha de cierre no puede ser anterior a la de apertura" });
  throw e;
}

// El servicio (opcional) debe ser de la misma tienda
async function validarServicio(servicioId, tiendaId) {
  if (servicioId === undefined || servicioId === null || servicioId === "") return { id: servicioId === undefined ? undefined : null };
  const s = await prisma.servicioConectividad.findUnique({ where: { id: Number(servicioId) || 0 } });
  if (!s || s.tiendaId !== tiendaId) return { error: "El servicio no pertenece a la tienda" };
  return { id: s.id };
}

router.post("/casos", soloGestor, async (req, res) => {
  const ticket = texto(req.body.ticket, 20)?.toUpperCase();
  if (!ticket) return res.status(400).json({ error: "El ticket es obligatorio" });
  const { tienda, error } = await buscarTienda(req, req.body.tienda);
  if (error) return res.status(error[0]).json({ error: error[1] });
  const r = datosCaso(req.body, false);
  if (r.error) return res.status(400).json({ error: r.error });
  const s = await validarServicio(req.body.servicioId, tienda.id);
  if (s.error) return res.status(400).json({ error: s.error });
  if (r.datos.fechaCierre && r.datos.fechaCierre < r.datos.fechaApertura) return res.status(400).json({ error: "La fecha de cierre no puede ser anterior a la de apertura" });
  try {
    const c = await prisma.caso.create({
      data: { ...r.datos, ticket, tiendaId: tienda.id, servicioId: s.id ?? null, creadoPorId: req.usuario.sub },
      include: incluirCaso,
    });
    res.status(201).json(planoCaso(c));
  } catch (e) {
    errorCaso(res, e);
  }
});

// PUT /api/conectividad/casos/:id : estado, avance, cierre, causa raíz, validación de la tienda
router.put("/casos/:id", soloGestor, async (req, res) => {
  const id = Number(req.params.id);
  const actual = Number.isInteger(id) && (await prisma.caso.findUnique({ where: { id }, include: { tienda: true } }));
  if (!actual) return res.status(404).json({ error: "Caso no encontrado" });
  const { error } = await buscarTienda(req, actual.tienda.codigoTienda);
  if (error) return res.status(error[0]).json({ error: error[1] });
  if (req.body.ticket !== undefined && texto(req.body.ticket, 20)?.toUpperCase() !== actual.ticket) return res.status(400).json({ error: "El ticket no se puede cambiar" });
  const r = datosCaso(req.body, true);
  if (r.error) return res.status(400).json({ error: r.error });
  const s = await validarServicio(req.body.servicioId, actual.tiendaId);
  if (s.error) return res.status(400).json({ error: s.error });
  if (s.id !== undefined) r.datos.servicioId = s.id;
  if (r.datos.estado === "cerrado" && !r.datos.fechaCierre && !actual.fechaCierre) return res.status(400).json({ error: "Para cerrar el caso indique la fecha de restablecimiento" });
  // Reabrir un caso borra la fecha de cierre
  if (r.datos.estado && r.datos.estado !== "cerrado" && r.datos.fechaCierre === undefined && actual.fechaCierre) r.datos.fechaCierre = null;
  try {
    const c = await prisma.caso.update({ where: { id }, data: r.datos, include: incluirCaso });
    res.json(planoCaso(c));
  } catch (e) {
    errorCaso(res, e);
  }
});

// ---------- Disponibilidad del mes por operador ----------
// GET /api/conectividad/disponibilidad?mes=AAAA-MM
// Suma los minutos caídos de los casos de conectividad del mes (recortados al mes) por servicio.
router.get("/disponibilidad", async (req, res) => {
  const m = /^(\d{4})-(\d{2})$/.exec(req.query.mes ?? "");
  const hoy = new Date();
  const [anio, mes] = m ? [Number(m[1]), Number(m[2]) - 1] : [hoy.getFullYear(), hoy.getMonth()];
  const inicio = new Date(anio, mes, 1);
  const fin = new Date(anio, mes + 1, 1);
  const casos = await prisma.caso.findMany({
    where: { tipo: "conectividad", servicioId: { not: null }, tienda: await filtroTienda(req), fechaApertura: { lt: fin }, OR: [{ fechaCierre: null }, { fechaCierre: { gte: inicio } }] },
    include: { servicio: { include: { operador: true } } },
  });
  const ahora = new Date();
  const porServicio = new Map();
  for (const c of casos) {
    const desde = Math.max(c.fechaApertura, inicio);
    const hasta = Math.min(c.fechaCierre ?? ahora, fin);
    const min = Math.max(0, (hasta - desde) / 60000);
    const s = porServicio.get(c.servicioId) ?? { operador: c.servicio.operador.nombre, minutos: 0 };
    s.minutos += min;
    porServicio.set(c.servicioId, s);
  }
  const porOperador = new Map();
  for (const s of porServicio.values()) {
    const o = porOperador.get(s.operador) ?? { operador: s.operador, serviciosConFalla: 0, incumplen: 0, minutosCaidos: 0 };
    o.serviciosConFalla++;
    o.minutosCaidos += s.minutos;
    if (1 - s.minutos / MINUTOS_MES < META_DISPONIBILIDAD) o.incumplen++;
    porOperador.set(s.operador, o);
  }
  res.json({
    mes: `${anio}-${String(mes + 1).padStart(2, "0")}`,
    meta: META_DISPONIBILIDAD,
    maxMinutos: Math.round(MINUTOS_MES * (1 - META_DISPONIBILIDAD) * 10) / 10,
    operadores: [...porOperador.values()].map((o) => ({ ...o, minutosCaidos: Math.round(o.minutosCaidos) })).sort((a, b) => a.operador.localeCompare(b.operador)),
  });
});

export default router;
