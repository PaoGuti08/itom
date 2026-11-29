import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requiereSesion, requiereRol } from "../lib/auth.js";
import { regionalesPermitidas } from "../lib/alcance.js";
import { texto, fechaCorta } from "../lib/destino.js";

// CU05 Gestionar solicitudes de equipos (RF09, RF10, RF11, RN01, RN03).
// 1. Se registra la solicitud con ticket (gestor, coordinador o analista, en sus regionales).
// 2. El gestor la asocia a una orden de compra.
// 3. Al llegar el equipo se registra la recepción por serial (el activo ya entró por Activos, CU04).
// 4. Al entregarlo se crea el movimiento de asignación; con todas las unidades entregadas la solicitud se cierra.
const router = Router();
router.use(requiereSesion, requiereRol("gestor", "subgerencia", "coordinador", "analista"));
const registra = requiereRol("gestor", "coordinador", "analista");
const soloGestor = requiereRol("gestor");

export const MOTIVOS = ["ingreso", "deuda", "renovacion_obsolescencia", "cambio_herramientas", "encargo_ascenso", "hurto_perdida", "reemplazo"];
const ESTADOS = ["abierta", "en_compra", "recibida", "cerrada", "anulada"];
const hoyTexto = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });

// Fecha AAAA-MM-DD que no sea futura; si no viene, hoy
function fechaDia(v) {
  if (v === undefined || v === null || v === "") return new Date(`${hoyTexto()}T00:00:00Z`);
  const f = fechaCorta(String(v));
  if (!f || f.toISOString().slice(0, 10) > hoyTexto()) return null;
  return f;
}

const incluir = {
  regional: { select: { abreviacion: true } },
  tienda: { select: { codigoTienda: true, nombre: true } },
  tipoEquipo: { select: { nombre: true } },
  activoActual: { select: { id: true, serial: true, finGarantia: true, fechaCompra: true } },
  ordenCompra: { select: { id: true, numero: true, proveedor: true, fecha: true } },
  creadoPor: { select: { nombre: true } },
  entregas: { include: { activo: { select: { id: true, serial: true, activoFijo: true, modelo: { select: { fabricante: true, modelo: true } } } } }, orderBy: { id: "asc" } },
};

const plano = (s) => ({
  id: s.id, ticket: s.ticket, regional: s.regional.abreviacion, tienda: s.tienda?.codigoTienda ?? null, nombreTienda: s.tienda?.nombre ?? null,
  tipoEquipo: s.tipoEquipo.nombre, cantidad: s.cantidad, motivo: s.motivo, usuarioDestino: s.usuarioDestino, cargo: s.cargo,
  equipoActual: s.activoActual, diagnostico: s.diagnostico, estado: s.estado, fecha: s.fecha, observaciones: s.observaciones,
  ordenCompra: s.ordenCompra, creadoPor: s.creadoPor.nombre,
  recibidas: s.entregas.length, entregadas: s.entregas.filter((e) => e.fechaEntrega).length,
  entregas: s.entregas.map((e) => ({
    id: e.id, activoId: e.activo.id, serial: e.activo.serial, activoFijo: e.activo.activoFijo,
    modelo: [e.activo.modelo.fabricante, e.activo.modelo.modelo].filter(Boolean).join(" "),
    fechaRecepcion: e.fechaRecepcion, fechaEntrega: e.fechaEntrega, actaFirmada: e.actaFirmada,
  })),
});

async function alcance(req) {
  const permitidas = await regionalesPermitidas(req.usuario.sub);
  return permitidas === null ? {} : { regionalId: { in: permitidas } };
}

async function cargar(req, id) {
  if (!Number.isInteger(id)) return null;
  return prisma.solicitud.findFirst({ where: { id, ...(await alcance(req)) }, include: incluir });
}

// ---------- Solicitudes ----------
// GET /api/compras/solicitudes?estado=&motivo=&regional=&q=
router.get("/solicitudes", async (req, res) => {
  const where = { ...(await alcance(req)) };
  if (req.query.estado) {
    if (!ESTADOS.includes(req.query.estado)) return res.status(400).json({ error: "Estado no válido" });
    where.estado = req.query.estado;
  }
  if (req.query.motivo) {
    if (!MOTIVOS.includes(req.query.motivo)) return res.status(400).json({ error: "Motivo no válido" });
    where.motivo = req.query.motivo;
  }
  if (req.query.regional) where.regional = { abreviacion: String(req.query.regional).toUpperCase().slice(0, 5) };
  const q = texto(req.query.q);
  if (q) where.OR = [{ ticket: { contains: q, mode: "insensitive" } }, { usuarioDestino: { contains: q, mode: "insensitive" } }];
  const lista = await prisma.solicitud.findMany({ where, include: incluir, orderBy: [{ fecha: "desc" }, { id: "desc" }], take: 1000 });
  res.json(lista.map(plano));
});

router.get("/solicitudes/:id", async (req, res) => {
  const s = await cargar(req, Number(req.params.id));
  if (!s) return res.status(404).json({ error: "Solicitud no encontrada" });
  res.json(plano(s));
});

// POST /api/compras/solicitudes
router.post("/solicitudes", registra, async (req, res) => {
  const b = req.body;
  const ticket = texto(b.ticket)?.toUpperCase().slice(0, 20);
  if (!ticket) return res.status(400).json({ error: "El ticket es obligatorio (RN03)" });
  if (!MOTIVOS.includes(b.motivo)) return res.status(400).json({ error: "Seleccione el motivo de la solicitud" });
  const cantidad = b.cantidad === undefined || b.cantidad === "" ? 1 : Number(b.cantidad);
  if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 500) return res.status(400).json({ error: "La cantidad debe ser un número entero mayor que cero" });
  const fecha = fechaDia(b.fecha);
  if (!fecha) return res.status(400).json({ error: "La fecha no es válida o es futura" });

  const tipo = await prisma.tipoEquipo.findUnique({ where: { nombre: String(b.tipoEquipo ?? "").trim().toUpperCase() } });
  if (!tipo) return res.status(400).json({ error: "Seleccione el tipo de equipo" });

  // El equipo actual: obligatorio para la renovación por obsolescencia; da la regional si no la dicen
  let actual = null;
  const serialActual = texto(b.serialActual)?.toUpperCase().replace(/\s/g, "");
  if (serialActual) {
    actual = await prisma.activo.findUnique({ where: { serial: serialActual }, include: { regional: true } });
    if (!actual) return res.status(400).json({ error: `El serial ${serialActual} no está registrado en ITOM` });
    const abierta = await prisma.solicitud.findFirst({ where: { activoActualId: actual.id, estado: { notIn: ["cerrada", "anulada"] } } });
    if (abierta) return res.status(409).json({ error: `El equipo ${serialActual} ya está en la solicitud ${abierta.ticket}` });
  }
  if (b.motivo === "renovacion_obsolescencia" && !actual) return res.status(400).json({ error: "Para la renovación por obsolescencia indique el serial del equipo que se renueva" });

  const abrev = texto(b.regional)?.toUpperCase() ?? actual?.regional?.abreviacion;
  const regional = abrev && (await prisma.regional.findUnique({ where: { abreviacion: abrev } }));
  if (!regional) return res.status(400).json({ error: "Seleccione la regional" });
  const permitidas = await regionalesPermitidas(req.usuario.sub);
  if (permitidas !== null && !permitidas.includes(regional.id)) return res.status(403).json({ error: "La regional no está entre las suyas" });

  let tiendaId = null;
  // En la renovación, si no dicen tienda, el equipo nuevo va a la tienda del equipo actual
  if (!texto(b.tienda) && actual?.tiendaId && actual.regionalId === regional.id) tiendaId = actual.tiendaId;
  if (texto(b.tienda)) {
    const t = await prisma.tienda.findUnique({ where: { codigoTienda: texto(b.tienda) }, include: { centro: true } });
    if (!t) return res.status(400).json({ error: "La tienda no existe" });
    if (t.centro.regionalId !== regional.id) return res.status(400).json({ error: "La tienda no es de la regional elegida" });
    tiendaId = t.id;
  }
  const usuarioDestino = texto(b.usuarioDestino)?.slice(0, 120) ?? actual?.responsable ?? null;
  if (!usuarioDestino && !tiendaId) return res.status(400).json({ error: "Indique para quién es el equipo (usuario o tienda)" });

  try {
    const s = await prisma.solicitud.create({
      data: {
        ticket, regionalId: regional.id, tiendaId, tipoEquipoId: tipo.id, cantidad, motivo: b.motivo,
        usuarioDestino, cargo: texto(b.cargo)?.slice(0, 80) ?? actual?.cargoResponsable ?? null,
        activoActualId: actual?.id ?? null, diagnostico: texto(b.diagnostico)?.slice(0, 200) ?? null,
        fecha, observaciones: texto(b.observaciones)?.slice(0, 500) ?? null, creadoPorId: req.usuario.sub,
      },
      include: incluir,
    });
    res.status(201).json(plano(s));
  } catch (e) {
    if (e.code === "P2002") return res.status(409).json({ error: `El ticket ${ticket} ya tiene una solicitud de ${tipo.nombre}` });
    throw e;
  }
});

// POST /api/compras/solicitudes/:id/anular  (solo si aún no llegó ningún equipo)
router.post("/solicitudes/:id/anular", soloGestor, async (req, res) => {
  const s = await cargar(req, Number(req.params.id));
  if (!s) return res.status(404).json({ error: "Solicitud no encontrada" });
  if (s.entregas.length > 0 || ["cerrada", "anulada"].includes(s.estado)) return res.status(400).json({ error: "Solo se anula una solicitud sin equipos recibidos" });
  const motivo = texto(req.body.motivo);
  if (!motivo) return res.status(400).json({ error: "Indique por qué se anula" });
  const nota = [s.observaciones, `Anulada: ${motivo}`].filter(Boolean).join(" · ").slice(0, 500);
  const n = await prisma.solicitud.update({ where: { id: s.id }, data: { estado: "anulada", observaciones: nota }, include: incluir });
  res.json(plano(n));
});

// ---------- Órdenes de compra (RF10) ----------
router.get("/ordenes", async (req, res) => {
  const ordenes = await prisma.ordenCompra.findMany({
    orderBy: { fecha: "desc" },
    include: { solicitudes: { where: await alcance(req), select: { cantidad: true, estado: true, _count: { select: { entregas: true } } } } },
  });
  res.json(ordenes.map((o) => ({
    id: o.id, numero: o.numero, proveedor: o.proveedor, fecha: o.fecha,
    solicitudes: o.solicitudes.length,
    unidades: o.solicitudes.reduce((t, s) => t + s.cantidad, 0),
    recibidas: o.solicitudes.reduce((t, s) => t + s._count.entregas, 0),
  })));
});

// Pasa solicitudes abiertas a la orden (quedan "en compra")
async function asociar(ordenId, ids) {
  const lista = await prisma.solicitud.findMany({ where: { id: { in: ids } } });
  if (lista.length !== ids.length) return { error: "Alguna solicitud no existe" };
  const noAbiertas = lista.filter((s) => s.estado !== "abierta");
  if (noAbiertas.length) return { error: `Solo se asocian solicitudes abiertas: ${noAbiertas.map((s) => s.ticket).join(", ")}` };
  await prisma.solicitud.updateMany({ where: { id: { in: ids } }, data: { ordenCompraId: ordenId, estado: "en_compra" } });
  return {};
}
const idsDe = (v) => (Array.isArray(v) ? [...new Set(v.map(Number))].filter(Number.isInteger) : []);

// POST /api/compras/ordenes { numero, proveedor, fecha, solicitudes: [ids] }
router.post("/ordenes", soloGestor, async (req, res) => {
  const numero = texto(req.body.numero)?.toUpperCase().slice(0, 20);
  const proveedor = texto(req.body.proveedor)?.slice(0, 120);
  if (!numero || !proveedor) return res.status(400).json({ error: "Indique el número de la orden y el proveedor" });
  const fecha = fechaDia(req.body.fecha);
  if (!fecha) return res.status(400).json({ error: "La fecha no es válida o es futura" });
  const ids = idsDe(req.body.solicitudes);
  if (ids.length === 0) return res.status(400).json({ error: "Seleccione al menos una solicitud" });
  try {
    const r = await prisma.$transaction(async (tx) => {
      const o = await tx.ordenCompra.create({ data: { numero, proveedor, fecha } });
      const lista = await tx.solicitud.findMany({ where: { id: { in: ids } } });
      if (lista.length !== ids.length) throw Object.assign(new Error("Alguna solicitud no existe"), { negocio: true });
      const noAbiertas = lista.filter((s) => s.estado !== "abierta");
      if (noAbiertas.length) throw Object.assign(new Error(`Solo se asocian solicitudes abiertas: ${noAbiertas.map((s) => s.ticket).join(", ")}`), { negocio: true });
      await tx.solicitud.updateMany({ where: { id: { in: ids } }, data: { ordenCompraId: o.id, estado: "en_compra" } });
      return o;
    });
    res.status(201).json({ id: r.id, numero: r.numero, solicitudes: ids.length });
  } catch (e) {
    if (e.negocio) return res.status(400).json({ error: e.message });
    if (e.code === "P2002") return res.status(409).json({ error: `Ya existe la orden ${numero}` });
    throw e;
  }
});

// POST /api/compras/ordenes/:id/solicitudes { solicitudes: [ids] }
router.post("/ordenes/:id/solicitudes", soloGestor, async (req, res) => {
  const o = await prisma.ordenCompra.findUnique({ where: { id: Number(req.params.id) || 0 } });
  if (!o) return res.status(404).json({ error: "Orden no encontrada" });
  const ids = idsDe(req.body.solicitudes);
  if (ids.length === 0) return res.status(400).json({ error: "Seleccione al menos una solicitud" });
  const r = await asociar(o.id, ids);
  if (r.error) return res.status(400).json({ error: r.error });
  res.json({ mensaje: `${ids.length} solicitud(es) asociadas a la orden ${o.numero}` });
});

// ---------- Recepción por serial (RF10) ----------
// POST /api/compras/solicitudes/:id/recepciones { serial, fecha }
router.post("/solicitudes/:id/recepciones", registra, async (req, res) => {
  const s = await cargar(req, Number(req.params.id));
  if (!s) return res.status(404).json({ error: "Solicitud no encontrada" });
  if (s.estado !== "en_compra") return res.status(400).json({ error: s.estado === "abierta" ? "La solicitud aún no tiene orden de compra" : "La solicitud ya tiene todos sus equipos recibidos" });
  const serial = texto(req.body.serial)?.toUpperCase().replace(/\s/g, "");
  if (!serial) return res.status(400).json({ error: "Indique el serial recibido" });
  const fecha = fechaDia(req.body.fecha);
  if (!fecha) return res.status(400).json({ error: "La fecha no es válida o es futura" });
  if (fecha < s.fecha) return res.status(400).json({ error: "La recepción no puede ser anterior a la solicitud" });

  const activo = await prisma.activo.findUnique({ where: { serial }, include: { modelo: true, entrega: { include: { solicitud: true } } } });
  if (!activo) return res.status(400).json({ error: `El serial ${serial} no está registrado: regístrelo primero en Activos (entrada)` });
  if (activo.entrega) return res.status(409).json({ error: `El serial ${serial} ya se recibió para la solicitud ${activo.entrega.solicitud.ticket}` });
  if (activo.modelo.tipoId !== s.tipoEquipoId) return res.status(400).json({ error: `El serial ${serial} no es ${s.tipoEquipo.nombre}` });
  if (activo.estado !== "bodega") return res.status(400).json({ error: `El serial ${serial} no está en bodega` });

  try {
    await prisma.$transaction(async (tx) => {
      await tx.entregaSolicitud.create({ data: { solicitudId: s.id, activoId: activo.id, fechaRecepcion: fecha } });
      const n = await tx.entregaSolicitud.count({ where: { solicitudId: s.id } });
      if (n > s.cantidad) throw Object.assign(new Error("La solicitud ya tiene todas sus unidades"), { negocio: true });
      if (n === s.cantidad) await tx.solicitud.update({ where: { id: s.id }, data: { estado: "recibida" } });
    });
  } catch (e) {
    if (e.negocio) return res.status(400).json({ error: e.message });
    if (e.code === "P2002") return res.status(409).json({ error: `El serial ${serial} ya se recibió para otra solicitud` });
    throw e;
  }
  res.status(201).json(plano(await cargar(req, s.id)));
});

// ---------- Entrega (RF11) ----------
// POST /api/compras/entregas/:id/entregar { fecha, actaFirmada }
// Crea el movimiento de asignación (a la tienda o a la persona) con el ticket de la solicitud.
router.post("/entregas/:id/entregar", registra, async (req, res) => {
  const e = await prisma.entregaSolicitud.findUnique({ where: { id: Number(req.params.id) || 0 }, include: { activo: true } });
  const s = e && (await cargar(req, e.solicitudId));
  if (!s) return res.status(404).json({ error: "Entrega no encontrada" });
  if (e.fechaEntrega) return res.status(400).json({ error: "Este equipo ya se entregó" });
  if (e.activo.estado !== "bodega") return res.status(400).json({ error: "El equipo ya no está en bodega" });
  const fecha = fechaDia(req.body.fecha);
  if (!fecha) return res.status(400).json({ error: "La fecha no es válida o es futura" });
  if (fecha < e.fechaRecepcion) return res.status(400).json({ error: "La entrega no puede ser anterior a la recepción" });
  const ultimo = await prisma.movimiento.findFirst({ where: { activoId: e.activoId }, orderBy: { fecha: "desc" } });
  // Entrega de hoy: el movimiento lleva la hora actual; de otro día, el mediodía de ese día en Colombia
  const fechaMov = fecha.toISOString().slice(0, 10) === hoyTexto() ? new Date() : new Date(fecha.getTime() + 17 * 3600000);
  if (ultimo && fechaMov < ultimo.fecha) return res.status(400).json({ error: "La entrega no puede ser anterior al último movimiento del equipo" });

  const { regionalId } = await prisma.solicitud.findUnique({ where: { id: s.id }, select: { regionalId: true } });
  const destino = s.tienda
    ? { tipoUbicacion: "tienda", tiendaId: (await prisma.tienda.findUnique({ where: { codigoTienda: s.tienda } })).id, sedeId: null }
    : { tipoUbicacion: "rodamiento", tiendaId: null, sedeId: null };
  await prisma.$transaction(async (tx) => {
    await tx.activo.update({
      where: { id: e.activoId },
      data: { ...destino, estado: "asignado", responsable: s.usuarioDestino, cargoResponsable: s.cargo, regionalId },
    });
    await tx.movimiento.create({
      data: {
        activoId: e.activoId, tipo: "asignacion", fecha: fechaMov,
        tiendaOrigenId: e.activo.tiendaId, sedeOrigenId: e.activo.sedeId, tiendaDestinoId: destino.tiendaId,
        responsableAnterior: e.activo.responsable, responsableNuevo: s.usuarioDestino,
        regionalOrigenId: e.activo.regionalId, regionalDestinoId: regionalId,
        ticket: s.ticket, observaciones: `Entrega de la solicitud ${s.ticket}`, usuarioId: req.usuario.sub,
      },
    });
    await tx.entregaSolicitud.update({ where: { id: e.id }, data: { fechaEntrega: fecha, actaFirmada: Boolean(req.body.actaFirmada) } });
    const entregadas = await tx.entregaSolicitud.count({ where: { solicitudId: s.id, fechaEntrega: { not: null } } });
    if (entregadas === s.cantidad) await tx.solicitud.update({ where: { id: s.id }, data: { estado: "cerrada" } });
  });
  res.json(plano(await cargar(req, s.id)));
});

// PATCH /api/compras/entregas/:id/acta  (el acta firmada llega después de la entrega)
router.patch("/entregas/:id/acta", registra, async (req, res) => {
  const e = await prisma.entregaSolicitud.findUnique({ where: { id: Number(req.params.id) || 0 } });
  const s = e && (await cargar(req, e.solicitudId));
  if (!s) return res.status(404).json({ error: "Entrega no encontrada" });
  if (!e.fechaEntrega) return res.status(400).json({ error: "Primero registre la entrega" });
  await prisma.entregaSolicitud.update({ where: { id: e.id }, data: { actaFirmada: true } });
  res.json(plano(await cargar(req, s.id)));
});

export default router;
