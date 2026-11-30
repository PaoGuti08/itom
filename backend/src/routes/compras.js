import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requiereSesion, requiereRol } from "../lib/auth.js";
import { regionalesPermitidas } from "../lib/alcance.js";
import { texto, fechaCorta } from "../lib/destino.js";
import { MOTIVOS_DENEGACION } from "../lib/celulares.js";
import { corteDe, verificacionesCompra, soportesCompra, TIPOS_SOLICITUD, CON_EQUIPO_ANTERIOR, DIAGNOSTICOS_EQUIPO, diagnosticoValido } from "../lib/compras.js";

// CU05 Gestionar solicitudes de equipos (RF09, RF10, RF11, RN01, RN03).
// 1. Se registra la solicitud con ticket (gestor, coordinador o analista, en sus regionales).
// 2. La gestora la revisa en el corte del mes (día 15, 11:59 p. m., o el siguiente día hábil) y la aprueba o la deniega.
// 3. Al llegar el equipo se registra la recepción por serial (el activo ya entró por Activos, CU04).
// 4. Al entregarlo se crea el movimiento de asignación; con todas las unidades entregadas la solicitud se cierra.
const router = Router();
router.use(requiereSesion, requiereRol("gestor", "subgerencia", "coordinador", "analista"));
const registra = requiereRol("gestor", "coordinador", "analista");
const soloGestor = requiereRol("gestor");

const ESTADOS = ["abierta", "aprobada", "denegada", "recibida", "cerrada", "anulada"];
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
  creadoPor: { select: { nombre: true } },
  revisadaPor: { select: { nombre: true } },
  entregas: { include: { activo: { select: { id: true, serial: true, activoFijo: true, fechaCompra: true, modelo: { select: { fabricante: true, modelo: true } }, itemDespacho: { select: { despacho: { select: { fechaDespacho: true, guia: true } } } } } } }, orderBy: { id: "asc" } },
};

const plano = (s) => ({
  id: s.id, ticket: s.ticket, regional: s.regional.abreviacion, tienda: s.tienda?.codigoTienda ?? null, nombreTienda: s.tienda?.nombre ?? null,
  tipoEquipo: s.tipoEquipo.nombre, cantidad: s.cantidad, tipo: s.tipo, tipoTexto: s.deuda ? "Deuda" : TIPOS_SOLICITUD[s.tipo], deuda: s.deuda,
  soportes: s.soportes ?? [], soportesLista: soportesCompra(s), usuarioDestino: s.usuarioDestino, cargo: s.cargo,
  equipoActual: s.activoActual, diagnostico: s.diagnostico, estado: s.estado, fecha: s.fecha, observaciones: s.observaciones,
  creadoPor: s.creadoPor.nombre, creadoEn: s.creadoEn, corte: corteDe(s.creadoEn).nombre,
  revisadaPor: s.revisadaPor?.nombre ?? null, revisadaEn: s.revisadaEn, motivoDenegacion: s.motivoDenegacion,
  verificacion: s.verificacion ?? {}, verificacionesLista: verificacionesCompra(s),
  recibidas: s.entregas.length, entregadas: s.entregas.filter((e) => e.fechaEntrega).length,
  entregas: s.entregas.map((e) => ({
    id: e.id, activoId: e.activo.id, serial: e.activo.serial, activoFijo: e.activo.activoFijo,
    modelo: [e.activo.modelo.fabricante, e.activo.modelo.modelo].filter(Boolean).join(" "),
    fechaRecepcion: e.fechaRecepcion, fechaEntrega: e.fechaEntrega, actaFirmada: e.actaFirmada,
    // Para la línea de tiempo: cuándo se compró y cuándo salió de Despachos
    fechaCompra: e.activo.fechaCompra, fechaDespacho: e.activo.itemDespacho?.despacho.fechaDespacho ?? null, guia: e.activo.itemDespacho?.despacho.guia ?? null,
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
// GET /api/compras/catalogo: lo que necesita el formulario (igual que el de celulares)
router.get("/catalogo", async (req, res) => {
  const permitidas = await regionalesPermitidas(req.usuario.sub);
  const regionales = await prisma.regional.findMany({
    where: permitidas === null ? {} : { id: { in: permitidas } },
    orderBy: { abreviacion: "asc" }, select: { id: true, abreviacion: true, codigo: true, nombre: true },
  });
  const tipos = Object.fromEntries(Object.entries(TIPOS_SOLICITUD).filter(([k]) => k !== "renovacion_obsolescencia"));
  res.json({
    tipos,
    conEquipoAnterior: CON_EQUIPO_ANTERIOR,
    diagnosticos: DIAGNOSTICOS_EQUIPO,
    // Soportes del ticket por tipo, con y sin "correo activo en DA" (este no aplica si el equipo es para una tienda)
    soportes: Object.fromEntries(Object.keys(tipos).map((t) => [t, {
      conUsuario: soportesCompra({ tipo: t, usuarioDestino: "x" }), paraTienda: soportesCompra({ tipo: t, usuarioDestino: null }),
    }])),
    regionales,
    tiposEquipo: (await prisma.tipoEquipo.findMany({ orderBy: { nombre: "asc" }, select: { id: true, nombre: true } })).filter((t) => t.nombre !== "CELULAR"),
    cargos: await prisma.cargoEmpresa.findMany({ select: { id: true, nombre: true, area: true }, orderBy: [{ area: "asc" }, { nombre: "asc" }] }),
  });
});

// GET /api/compras/solicitudes?estado=&tipo=&regional=&q=
router.get("/solicitudes", async (req, res) => {
  const where = { ...(await alcance(req)) };
  if (req.query.estado) {
    if (!ESTADOS.includes(req.query.estado)) return res.status(400).json({ error: "Estado no válido" });
    where.estado = req.query.estado;
  }
  if (req.query.tipo) {
    if (!TIPOS_SOLICITUD[req.query.tipo]) return res.status(400).json({ error: "Tipo no válido" });
    where.tipo = req.query.tipo;
  }
  if (req.query.regional) where.regional = { abreviacion: String(req.query.regional).toUpperCase().slice(0, 5) };
  // ámbito: compras (otros activos) o renovación por obsolescencia, que se manejan en páginas aparte
  if (req.query.ambito === "renovacion") where.tipo = "renovacion_obsolescencia";
  else if (req.query.ambito === "compras" && !where.tipo) where.tipo = { not: "renovacion_obsolescencia" };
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
// Valida lo que llega del formulario (igual para registrar y para corregir una denegada)
async function validar(req, b, excluir = null) {
  const ticket = texto(b.ticket)?.toUpperCase().slice(0, 20);
  if (!ticket) return { status: 400, error: "El ticket es obligatorio (RN03)" };
  if (!TIPOS_SOLICITUD[b.tipo]) return { status: 400, error: "Elige el tipo de solicitud" };
  const renovacion = b.tipo === "renovacion_obsolescencia";
  const cantidad = b.cantidad === undefined || b.cantidad === "" ? 1 : Number(b.cantidad);
  if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 500) return { status: 400, error: "La cantidad debe ser un número entero mayor que cero" };
  const fecha = fechaDia(b.fecha);
  if (!fecha) return { status: 400, error: "La fecha no es válida o es futura" };

  const tipo = await prisma.tipoEquipo.findUnique({ where: { nombre: String(b.tipoEquipo ?? "").trim().toUpperCase() } });
  if (!tipo) return { status: 400, error: "Seleccione el tipo de equipo" };

  // El equipo actual: obligatorio para la renovación por obsolescencia; da la regional si no la dicen
  let actual = null;
  const serialActual = texto(b.serialActual)?.toUpperCase().replace(/\s/g, "");
  if (serialActual) {
    actual = await prisma.activo.findUnique({ where: { serial: serialActual }, include: { regional: true } });
    if (!actual) return { status: 400, error: `El serial ${serialActual} no está registrado en ITOM` };
    const abierta = await prisma.solicitud.findFirst({ where: { activoActualId: actual.id, estado: { notIn: ["cerrada", "anulada"] }, ...(excluir ? { id: { not: excluir } } : {}) } });
    if (abierta) return { status: 409, error: `El equipo ${serialActual} ya está en la solicitud ${abierta.ticket}` };
  }
  if (renovacion && !actual) return { status: 400, error: "Para la renovación por obsolescencia indique el serial del equipo que se renueva" };
  // Obsolescencia = equipo fuera de garantía
  if (renovacion && !(actual.finGarantia && actual.finGarantia.toISOString().slice(0, 10) <= hoyTexto())) {
    return { status: 400, error: `El equipo ${actual.serial} aún está en garantía${actual.finGarantia ? ` hasta el ${actual.finGarantia.toISOString().slice(0, 10)}` : " (sin fecha de fin de garantía)"}` };
  }

  const abrev = texto(b.regional)?.toUpperCase() ?? actual?.regional?.abreviacion;
  const regional = abrev && (await prisma.regional.findUnique({ where: { abreviacion: abrev } }));
  if (!regional) return { status: 400, error: "Seleccione la regional" };
  const permitidas = await regionalesPermitidas(req.usuario.sub);
  if (permitidas !== null && !permitidas.includes(regional.id)) return { status: 403, error: "La regional no está entre las suyas" };

  let tiendaId = null;
  // En la renovación, si no dicen tienda, el equipo nuevo va a la tienda del equipo actual
  if (!texto(b.tienda) && actual?.tiendaId && actual.regionalId === regional.id) tiendaId = actual.tiendaId;
  if (texto(b.tienda)) {
    const t = await prisma.tienda.findUnique({ where: { codigoTienda: texto(b.tienda) }, include: { centro: true } });
    if (!t) return { status: 400, error: "La tienda no existe" };
    if (t.centro.regionalId !== regional.id) return { status: 400, error: "La tienda no es de la regional elegida" };
    tiendaId = t.id;
  }
  const usuarioDestino = texto(b.usuarioDestino)?.slice(0, 120) ?? actual?.responsable ?? null;
  if (!usuarioDestino && !tiendaId) return { status: 400, error: "Indique para quién es el equipo (usuario o tienda)" };

  // Igual que celulares: equipo anterior con diagnóstico y soportes del ticket (la renovación no los pide)
  const diagnostico = texto(b.diagnostico)?.slice(0, 200) ?? null;
  const soportes = Array.isArray(b.soportes) ? [...new Set(b.soportes.map(String))] : [];
  if (!renovacion) {
    if (CON_EQUIPO_ANTERIOR.includes(b.tipo)) {
      if (!actual) return { status: 400, error: "Indique el serial del equipo que se reemplaza (registrado en ITOM)" };
      if (!diagnosticoValido(diagnostico)) return { status: 400, error: "Elige el diagnóstico del equipo anterior" };
    }
    const sinMarcar = soportesCompra({ tipo: b.tipo, usuarioDestino }).filter((x) => !x.opcional && !soportes.includes(x.clave));
    if (sinMarcar.length) return { status: 400, error: `Faltan soportes del ticket: ${sinMarcar.map((x) => x.texto).join("; ")}` };
  }

  return {
    ticket, tipo,
    data: {
      ticket, regionalId: regional.id, tiendaId, tipoEquipoId: tipo.id, cantidad, tipo: b.tipo,
      deuda: b.tipo === "ingreso" && b.deuda === true, soportes: renovacion ? [] : soportes,
      usuarioDestino, cargo: texto(b.cargo)?.slice(0, 80) ?? actual?.cargoResponsable ?? null,
      activoActualId: actual?.id ?? null, diagnostico,
      fecha, observaciones: texto(b.observaciones)?.slice(0, 500) ?? null,
    },
  };
}

router.post("/solicitudes", registra, async (req, res) => {
  const v = await validar(req, req.body);
  if (v.error) return res.status(v.status).json({ error: v.error });
  const renovacion = v.data.tipo === "renovacion_obsolescencia";
  try {
    const s = await prisma.solicitud.create({
      data: {
        ...v.data, creadoPorId: req.usuario.sub,
        // La renovación por obsolescencia va aparte: solo ticket e información general, sin revisión ni soportes
        ...(renovacion ? { estado: "aprobada" } : {}),
      },
      include: incluir,
    });
    res.status(201).json(plano(s));
  } catch (e) {
    if (e.code === "P2002") return res.status(409).json({ error: `El ticket ${v.ticket} ya tiene una solicitud de ${v.tipo.nombre}` });
    throw e;
  }
});

// PUT /api/compras/solicitudes/:id: corregir una denegada y enviarla de nuevo (como en celulares)
router.put("/solicitudes/:id", registra, async (req, res) => {
  const s = await cargar(req, Number(req.params.id));
  if (!s) return res.status(404).json({ error: "Solicitud no encontrada" });
  if (s.estado !== "denegada") return res.status(400).json({ error: "Solo se corrigen las solicitudes denegadas" });
  if (req.body?.tipo === "renovacion_obsolescencia") return res.status(400).json({ error: "Elige el tipo de solicitud" });
  const v = await validar(req, req.body, s.id);
  if (v.error) return res.status(v.status).json({ error: v.error });
  try {
    const n = await prisma.solicitud.update({
      where: { id: s.id },
      data: { ...v.data, estado: "abierta", creadoEn: new Date(), verificacion: {} },
      include: incluir,
    });
    res.json(plano(n));
  } catch (e) {
    if (e.code === "P2002") return res.status(409).json({ error: `El ticket ${v.ticket} ya tiene una solicitud de ${v.tipo.nombre}` });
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

const SIN_REVISION = "La renovación por obsolescencia no pasa por revisión";

// ---------- Revisión de la gestora (igual que los celulares; corte mensual) ----------
// GET /api/compras/revision: abiertas por revisar, aprobadas sin recibir completas y denegadas del corte actual
router.get("/revision", soloGestor, async (req, res) => {
  const corte = corteDe();
  const lista = await prisma.solicitud.findMany({
    where: { tipo: { not: "renovacion_obsolescencia" }, OR: [{ estado: { in: ["abierta", "aprobada"] } }, { estado: "denegada", revisadaEn: { gte: corte.inicio } }] },
    include: incluir,
    orderBy: [{ regional: { abreviacion: "asc" } }, { creadoEn: "asc" }],
  });
  // Las registradas después del último cierre son del corte siguiente: se pueden ir revisando
  res.json({
    inicio: corte.inicio, cierre: corte.cierre, nombre: corte.nombre, anterior: corteDe(new Date(corte.inicio.getTime() - 1)).nombre, motivos: MOTIVOS_DENEGACION,
    solicitudes: lista.map((s) => ({ ...plano(s), despuesDelCierre: s.estado === "abierta" && s.creadoEn >= corte.inicio })),
  });
});

// GET /api/compras/aprobadas: solicitudes aprobadas (o ya recibidas/cerradas), agrupadas por corte
router.get("/aprobadas", async (req, res) => {
  const lista = await prisma.solicitud.findMany({
    where: { ...(await alcance(req)), tipo: { not: "renovacion_obsolescencia" }, estado: { in: ["aprobada", "recibida", "cerrada"] } },
    include: incluir,
    orderBy: [{ creadoEn: "desc" }],
    take: 1000,
  });
  const cortes = new Map();
  for (const s of lista) {
    const c = corteDe(s.creadoEn);
    if (!cortes.has(c.nombre)) cortes.set(c.nombre, { nombre: c.nombre, cierre: c.cierre, solicitudes: [] });
    cortes.get(c.nombre).solicitudes.push(plano(s));
  }
  res.json([...cortes.values()]);
});

// PUT /api/compras/solicitudes/:id/verificacion { clave, valor }: los checks de la revisión (como en celulares)
router.put("/solicitudes/:id/verificacion", soloGestor, async (req, res) => {
  const s = await cargar(req, Number(req.params.id));
  if (!s) return res.status(404).json({ error: "Solicitud no encontrada" });
  if (s.tipo === "renovacion_obsolescencia") return res.status(400).json({ error: SIN_REVISION });
  if (s.estado !== "abierta") return res.status(400).json({ error: "Solo se revisan las solicitudes abiertas" });
  const clave = String(req.body?.clave ?? "");
  if (!verificacionesCompra(s).some((v) => v.clave === clave)) return res.status(400).json({ error: "Revisión no válida para esta solicitud" });
  const n = await prisma.solicitud.update({
    where: { id: s.id }, data: { verificacion: { ...(s.verificacion || {}), [clave]: req.body?.valor === true } }, include: incluir,
  });
  res.json(plano(n));
});

router.post("/solicitudes/:id/aprobar", soloGestor, async (req, res) => {
  const s = await cargar(req, Number(req.params.id));
  if (!s) return res.status(404).json({ error: "Solicitud no encontrada" });
  if (s.tipo === "renovacion_obsolescencia") return res.status(400).json({ error: SIN_REVISION });
  if (s.estado !== "abierta") return res.status(400).json({ error: "Solo se aprueban las solicitudes abiertas" });
  const pendientes = verificacionesCompra(s).filter((v) => !(s.verificacion || {})[v.clave]);
  if (pendientes.length) return res.status(400).json({ error: `Falta revisar: ${pendientes.map((v) => v.texto).join(", ")}` });
  const n = await prisma.solicitud.update({
    where: { id: s.id }, data: { estado: "aprobada", revisadaPorId: req.usuario.sub, revisadaEn: new Date(), motivoDenegacion: null }, include: incluir,
  });
  res.json(plano(n));
});

// Denegar con motivo: le llega a quien la registró en la campana
router.post("/solicitudes/:id/denegar", soloGestor, async (req, res) => {
  const s = await cargar(req, Number(req.params.id));
  if (!s) return res.status(404).json({ error: "Solicitud no encontrada" });
  if (s.tipo === "renovacion_obsolescencia") return res.status(400).json({ error: SIN_REVISION });
  if (!["abierta", "aprobada"].includes(s.estado) || s.entregas.length > 0) return res.status(400).json({ error: "Esta solicitud ya no se puede denegar" });
  const motivo = MOTIVOS_DENEGACION.includes(req.body?.motivo) ? req.body.motivo : null;
  const comentario = texto(req.body?.comentario)?.slice(0, 200);
  if (!motivo) return res.status(400).json({ error: "Elige el motivo" });
  if (motivo === "Otro" && !comentario) return res.status(400).json({ error: "Escribe el motivo" });
  const detalle = [motivo, comentario].filter(Boolean).join(". ");
  const [n] = await prisma.$transaction([
    prisma.solicitud.update({
      where: { id: s.id }, data: { estado: "denegada", motivoDenegacion: detalle, revisadaPorId: req.usuario.sub, revisadaEn: new Date() }, include: incluir,
    }),
    prisma.notificacion.create({
      data: {
        usuarioId: s.creadoPorId,
        titulo: "Solicitud de compra denegada",
        mensaje: `${s.tipoEquipo.nombre} (ticket ${s.ticket}): ${detalle}. Corrígela y envíala de nuevo.`.slice(0, 500),
        enlace: `/compras/${s.id}`,
      },
    }),
  ]);
  res.json(plano(n));
});

// Reenviar una denegada (quien registra, en sus regionales): vuelve a abierta para el siguiente corte
router.post("/solicitudes/:id/reenviar", registra, async (req, res) => {
  const s = await cargar(req, Number(req.params.id));
  if (!s) return res.status(404).json({ error: "Solicitud no encontrada" });
  if (s.estado !== "denegada") return res.status(400).json({ error: "Solo se reenvían las solicitudes denegadas" });
  const obs = texto(req.body?.observaciones);
  const n = await prisma.solicitud.update({
    where: { id: s.id },
    data: { estado: "abierta", creadoEn: new Date(), ...(obs ? { observaciones: obs.slice(0, 500) } : {}) },
    include: incluir,
  });
  res.json(plano(n));
});

// Deshacer la revisión (por si se aprobó o denegó por error, antes de recibir equipos)
router.post("/solicitudes/:id/deshacer", soloGestor, async (req, res) => {
  const s = await cargar(req, Number(req.params.id));
  if (!s) return res.status(404).json({ error: "Solicitud no encontrada" });
  if (s.tipo === "renovacion_obsolescencia") return res.status(400).json({ error: SIN_REVISION });
  if (!["aprobada", "denegada"].includes(s.estado) || s.entregas.length > 0) return res.status(400).json({ error: "Esta revisión ya no se puede deshacer" });
  const n = await prisma.solicitud.update({
    where: { id: s.id }, data: { estado: "abierta", revisadaPorId: null, revisadaEn: null, motivoDenegacion: null }, include: incluir,
  });
  res.json(plano(n));
});

// ---------- Recepción por serial (RF10) ----------
// POST /api/compras/solicitudes/:id/recepciones { serial, fecha }
router.post("/solicitudes/:id/recepciones", registra, async (req, res) => {
  const s = await cargar(req, Number(req.params.id));
  if (!s) return res.status(404).json({ error: "Solicitud no encontrada" });
  if (s.estado !== "aprobada") return res.status(400).json({ error: ["abierta", "denegada"].includes(s.estado) ? "La solicitud aún no está aprobada" : "La solicitud ya tiene todos sus equipos recibidos" });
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
