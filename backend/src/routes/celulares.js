import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requiereSesion } from "../lib/auth.js";
import { filtroRegional } from "../lib/alcance.js";
import {
  TIPOS, ACTIVACIONES, CON_EQUIPO_ANTERIOR, DIAGNOSTICOS, MOTIVOS_DENEGACION,
  soportesDe, verificacionesDe, faltantes, nombreLote, hoyColombia, inicioSemana, enmascarar,
} from "../lib/celulares.js";

const router = Router();
router.use(requiereSesion);

// Quién hace qué
const REGIONALES = ["coordinador", "analista"];
const esGestor = (u) => u.rol === "gestor" || u.esAdmin;
const puedeSolicitar = (u) => REGIONALES.includes(u.rol) || esGestor(u);
const esColaboracion = (u) => u.rol === "colaboracion_ti";
// Ven la cédula completa: la gestora, Colaboración TI (la necesita para activar la SIM) y quien la diligencia
const veCedula = (u, s) => esGestor(u) || esColaboracion(u) || s.creadoPorId === u.sub;

const INCLUIR = {
  regional: { select: { id: true, abreviacion: true, codigo: true, nombre: true } },
  creadoPor: { select: { id: true, nombre: true } },
  revisadaPor: { select: { nombre: true } },
  lote: { select: { id: true, nombre: true } },
};

// Cómo sale una solicitud hacia las pantallas
function presentar(s, u) {
  return {
    ...s,
    cedula: veCedula(u, s) ? s.cedula : enmascarar(s.cedula),
    esMia: s.creadoPorId === u.sub, // solo quien la creó la edita y la envía
    tipoTexto: s.tipo ? TIPOS[s.tipo] : null,
    activacionTexto: s.tipoActivacion ? ACTIVACIONES[s.tipoActivacion] : null,
    soportesLista: s.tipo ? soportesDe(s.tipo, s.garantiaVigente) : [],
    verificacionesLista: s.tipo ? verificacionesDe(s.tipo) : [],
    faltantes: faltantes(s),
    despuesDelCierre: s.fechaEnvio ? s.fechaEnvio >= inicioSemana() : false,
  };
}

// Limpia lo que llega del formulario. Guardar no exige nada: se puede guardar a medias.
const texto = (v, max) => {
  if (v === null || v === undefined) return null;
  const t = String(v).trim().slice(0, max);
  return t === "" ? null : t;
};
const soloDigitos = (v, max) => (texto(v, max) ? String(v).replace(/\s/g, "").toUpperCase() : null);
function datosDelFormulario(b) {
  const tipo = Object.hasOwn(TIPOS, b.tipo) ? b.tipo : null;
  const conAnterior = CON_EQUIPO_ANTERIOR.includes(tipo);
  const activaSim = b.activaSim === true;
  return {
    regionalId: Number.isInteger(b.regionalId) ? b.regionalId : null,
    usuarioCorreo: texto(b.usuarioCorreo, 120)?.toLowerCase() ?? null,
    esCelularArea: b.esCelularArea === true,
    areaNombre: b.esCelularArea === true ? texto(b.areaNombre, 80) : null,
    cargo: texto(b.cargo, 80),
    ticket: texto(b.ticket, 30),
    tipo,
    deuda: tipo === "ingreso" && b.deuda === true,
    activaSim,
    tipoActivacion: activaSim && Object.hasOwn(ACTIVACIONES, b.tipoActivacion) ? b.tipoActivacion : null,
    cedula: activaSim ? soloDigitos(b.cedula, 12) : null,
    iccid: activaSim ? soloDigitos(b.iccid, 22) : null,
    garantiaVigente: tipo === "renovacion" && typeof b.garantiaVigente === "boolean" ? b.garantiaVigente : null,
    anteriorConservaEquipo: tipo === "reemplazo" && b.anteriorConservaEquipo === true,
    modeloAnterior: conAnterior ? texto(b.modeloAnterior, 60) : null,
    serialAnterior: conAnterior ? texto(b.serialAnterior, 40)?.toUpperCase() ?? null : null,
    imeiAnterior: conAnterior ? soloDigitos(b.imeiAnterior, 15) : null,
    responsableAnterior: conAnterior ? texto(b.responsableAnterior, 120)?.toLowerCase() ?? null : null,
    diagnostico: conAnterior ? texto(b.diagnostico, 80) : null,
    observaciones: texto(b.observaciones, 500),
    soportes: Array.isArray(b.soportes) ? b.soportes.filter((x) => typeof x === "string").slice(0, 20) : [],
  };
}

// La regional elegida debe ser una de las del usuario
async function regionalPermitida(u, regionalId) {
  if (!regionalId) return true;
  const filtro = await filtroRegional(u.sub);
  if (!filtro.regionalId) return true; // nacional
  return filtro.regionalId.in.includes(regionalId);
}

// Trae una solicitud que el usuario puede ver
async function buscar(u, id) {
  const s = await prisma.solicitudCelular.findUnique({ where: { id }, include: INCLUIR });
  if (!s) return null;
  if (esGestor(u)) return s;
  if (esColaboracion(u)) return s.loteId ? s : null;
  if (!REGIONALES.includes(u.rol)) return null;
  return s.creadoPorId === u.sub || (await regionalPermitida(u, s.regionalId)) ? s : null;
}

// ---------- Listas para el formulario ----------
router.get("/catalogo", async (req, res) => {
  const filtro = await filtroRegional(req.usuario.sub);
  const regionales = await prisma.regional.findMany({
    where: filtro.regionalId ? { id: filtro.regionalId } : {},
    orderBy: { abreviacion: "asc" },
    select: { id: true, abreviacion: true, codigo: true, nombre: true, sedes: { where: { tipo: "cedi" }, select: { direccion: true }, take: 1 } },
  });
  const soportes = {};
  for (const t of Object.keys(TIPOS)) {
    soportes[t] = t === "renovacion"
      ? { conGarantia: soportesDe(t, true), sinGarantia: soportesDe(t, false) }
      : soportesDe(t);
  }
  res.json({
    tipos: TIPOS,
    activaciones: ACTIVACIONES,
    conEquipoAnterior: CON_EQUIPO_ANTERIOR,
    diagnosticos: DIAGNOSTICOS,
    motivos: MOTIVOS_DENEGACION,
    soportes,
    regionales: regionales.map(({ sedes, ...r }) => ({ ...r, direccion: sedes[0]?.direccion ?? null })),
  });
});

// ---------- Solicitudes del regional ----------
router.get("/", async (req, res) => {
  const u = req.usuario;
  let where;
  if (esGestor(u)) where = {};
  else if (esColaboracion(u)) where = { loteId: { not: null } };
  else if (REGIONALES.includes(u.rol)) {
    const filtro = await filtroRegional(u.sub);
    where = { OR: [{ creadoPorId: u.sub }, { ...filtro, estado: { not: "borrador" } }] };
  } else return res.status(403).json({ error: "No tiene permiso para ver solicitudes de celulares" });
  if (req.query.estado) where.estado = String(req.query.estado);
  const lista = await prisma.solicitudCelular.findMany({ where, include: INCLUIR, orderBy: { actualizadaEn: "desc" }, take: 500 });
  res.json(lista.map((s) => presentar(s, u)));
});

// Solicitudes anteriores del mismo usuario (para la alerta del formulario).
// Si es el celular de un área, solo cuenta lo pedido para esa misma área.
router.get("/historial", async (req, res) => {
  const correo = texto(req.query.correo, 120)?.toLowerCase();
  if (!correo) return res.json([]);
  const area = texto(req.query.area, 80);
  const excluir = Number(req.query.excluir) || 0;
  const previas = await prisma.solicitudCelular.findMany({
    where: {
      usuarioCorreo: correo,
      estado: { not: "borrador" },
      id: { not: excluir },
      ...(area ? { esCelularArea: true, areaNombre: { equals: area, mode: "insensitive" } } : { esCelularArea: false }),
    },
    include: INCLUIR,
    orderBy: { fechaEnvio: "desc" },
    take: 5,
  });
  res.json(previas.map((s) => ({ id: s.id, tipoTexto: TIPOS[s.tipo], estado: s.estado, fechaEnvio: s.fechaEnvio, regional: s.regional?.abreviacion, lote: s.lote?.nombre ?? null })));
});

// ---------- Revisión de la gestora (lunes) ----------
router.get("/revision", async (req, res) => {
  if (!esGestor(req.usuario)) return res.status(403).json({ error: "Solo la gestora revisa las solicitudes" });
  const lista = await prisma.solicitudCelular.findMany({
    where: { OR: [{ estado: { in: ["enviada", "aprobada"] } }, { estado: "denegada", revisadaEn: { gte: inicioSemana() } }] },
    include: INCLUIR,
    orderBy: [{ regional: { abreviacion: "asc" } }, { fechaEnvio: "asc" }],
  });
  res.json({ cierre: inicioSemana(), nombreLote: nombreLote(hoyColombia()), solicitudes: lista.map((s) => presentar(s, req.usuario)) });
});

// ---------- Lotes ----------
router.get("/lotes", async (req, res) => {
  const u = req.usuario;
  if (!esGestor(u) && !esColaboracion(u)) return res.status(403).json({ error: "No tiene permiso para ver los lotes" });
  const lotes = await prisma.loteCelulares.findMany({
    orderBy: { creadoEn: "desc" },
    take: 50,
    include: { creadoPor: { select: { nombre: true } }, solicitudes: { select: { estado: true } } },
  });
  res.json(lotes.map(({ solicitudes, ...l }) => ({
    ...l, total: solicitudes.length, despachadas: solicitudes.filter((s) => s.estado === "despachada").length,
  })));
});

router.get("/lotes/:id", async (req, res) => {
  const u = req.usuario;
  if (!esGestor(u) && !esColaboracion(u)) return res.status(403).json({ error: "No tiene permiso para ver los lotes" });
  const lote = await prisma.loteCelulares.findUnique({
    where: { id: Number(req.params.id) },
    include: { creadoPor: { select: { nombre: true } }, solicitudes: { include: INCLUIR, orderBy: [{ regional: { abreviacion: "asc" } }, { id: "asc" }] } },
  });
  if (!lote) return res.status(404).json({ error: "Lote no encontrado" });
  res.json({ ...lote, solicitudes: lote.solicitudes.map((s) => presentar(s, u)) });
});

// Arma el lote de hoy con las aprobadas que llegaron antes del cierre (domingo 11:59 p. m.) y se lo envía a Colaboración TI.
// Las que llegaron después quedan para el lote del lunes siguiente, aunque ya estén aprobadas.
router.post("/lotes", async (req, res) => {
  const u = req.usuario;
  if (!esGestor(u)) return res.status(403).json({ error: "Solo la gestora arma el lote" });
  const aprobadas = await prisma.solicitudCelular.findMany({
    where: { estado: "aprobada", loteId: null, fechaEnvio: { lt: inicioSemana() } },
    select: { id: true },
  });
  if (!aprobadas.length) return res.status(400).json({ error: "No hay solicitudes aprobadas para el lote" });
  const fecha = hoyColombia();
  // Si ya hubo un lote hoy, el segundo lleva (2), y así
  const base = nombreLote(fecha);
  const mismosDia = await prisma.loteCelulares.count({ where: { nombre: { startsWith: base } } });
  const nombre = mismosDia ? `${base} (${mismosDia + 1})` : base;
  const lote = await prisma.$transaction(async (tx) => {
    const l = await tx.loteCelulares.create({ data: { nombre, fecha, creadoPorId: u.sub } });
    await tx.solicitudCelular.updateMany({ where: { id: { in: aprobadas.map((a) => a.id) } }, data: { loteId: l.id, estado: "en_lote" } });
    const colaboracion = await tx.usuario.findMany({ where: { rol: "colaboracion_ti", activo: true }, select: { id: true } });
    await tx.notificacion.createMany({
      data: colaboracion.map((c) => ({
        usuarioId: c.id, titulo: "Nueva solicitud de celulares",
        mensaje: `${nombre}: ${aprobadas.length} celular${aprobadas.length === 1 ? "" : "es"} por revisar y despachar.`,
        enlace: `/celulares/lotes/${l.id}`,
      })),
    });
    return l;
  });
  res.status(201).json({ ...lote, total: aprobadas.length });
});

// ---------- Una solicitud ----------
router.get("/:id", async (req, res) => {
  const s = await buscar(req.usuario, Number(req.params.id));
  if (!s) return res.status(404).json({ error: "Solicitud no encontrada" });
  res.json(presentar(s, req.usuario));
});

// Crear (queda en borrador)
router.post("/", async (req, res) => {
  const u = req.usuario;
  if (!puedeSolicitar(u)) return res.status(403).json({ error: "No tiene permiso para solicitar celulares" });
  const datos = datosDelFormulario(req.body || {});
  if (!(await regionalPermitida(u, datos.regionalId))) return res.status(403).json({ error: "Esa regional no es de las suyas" });
  const s = await prisma.solicitudCelular.create({ data: { ...datos, creadoPorId: u.sub }, include: INCLUIR });
  res.status(201).json(presentar(s, u));
});

// Guardar cambios: solo quien la creó, y solo mientras está en borrador o fue denegada
router.put("/:id", async (req, res) => {
  const u = req.usuario;
  const s = await buscar(u, Number(req.params.id));
  if (!s || s.creadoPorId !== u.sub) return res.status(404).json({ error: "Solicitud no encontrada" });
  if (!["borrador", "denegada"].includes(s.estado)) return res.status(400).json({ error: "La solicitud ya fue enviada y no se puede cambiar" });
  const datos = datosDelFormulario(req.body || {});
  if (!(await regionalPermitida(u, datos.regionalId))) return res.status(403).json({ error: "Esa regional no es de las suyas" });
  const nueva = await prisma.solicitudCelular.update({ where: { id: s.id }, data: datos, include: INCLUIR });
  res.json(presentar(nueva, u));
});

// Enviar: solo si está completa
router.post("/:id/enviar", async (req, res) => {
  const u = req.usuario;
  const s = await buscar(u, Number(req.params.id));
  if (!s || s.creadoPorId !== u.sub) return res.status(404).json({ error: "Solicitud no encontrada" });
  if (!["borrador", "denegada"].includes(s.estado)) return res.status(400).json({ error: "La solicitud ya fue enviada" });
  const f = faltantes(s);
  if (f.length) return res.status(400).json({ error: `Falta: ${f.join(", ")}`, faltantes: f });
  const nueva = await prisma.solicitudCelular.update({
    where: { id: s.id },
    data: { estado: "enviada", fechaEnvio: new Date(), motivoDenegacion: null, comentarioDenegacion: null, verificacion: {}, revisadaPorId: null, revisadaEn: null },
    include: INCLUIR,
  });
  res.json(presentar(nueva, u));
});

// Borrar un borrador
router.delete("/:id", async (req, res) => {
  const u = req.usuario;
  const s = await buscar(u, Number(req.params.id));
  if (!s || s.creadoPorId !== u.sub) return res.status(404).json({ error: "Solicitud no encontrada" });
  if (s.estado !== "borrador") return res.status(400).json({ error: "Solo se borran los borradores" });
  await prisma.solicitudCelular.delete({ where: { id: s.id } });
  res.json({ ok: true });
});

// ---------- Acciones de la gestora ----------
async function paraRevisar(req, res) {
  if (!esGestor(req.usuario)) { res.status(403).json({ error: "Solo la gestora revisa las solicitudes" }); return null; }
  const s = await buscar(req.usuario, Number(req.params.id));
  if (!s) { res.status(404).json({ error: "Solicitud no encontrada" }); return null; }
  return s;
}

// Marca o desmarca uno de sus checks (Correo activo en DA, Solicitud TH, OK DR, Foto, Fiscalía)
router.put("/:id/verificacion", async (req, res) => {
  const s = await paraRevisar(req, res);
  if (!s) return;
  if (s.estado !== "enviada") return res.status(400).json({ error: "Solo se revisan las solicitudes enviadas" });
  const { clave, valor } = req.body || {};
  if (!verificacionesDe(s.tipo).some((v) => v.clave === clave)) return res.status(400).json({ error: "Revisión no válida para este tipo" });
  const nueva = await prisma.solicitudCelular.update({
    where: { id: s.id },
    data: { verificacion: { ...(s.verificacion || {}), [clave]: valor === true } },
    include: INCLUIR,
  });
  res.json(presentar(nueva, req.usuario));
});

router.post("/:id/aprobar", async (req, res) => {
  const s = await paraRevisar(req, res);
  if (!s) return;
  if (s.estado !== "enviada") return res.status(400).json({ error: "Solo se aprueban las solicitudes enviadas" });
  const pendientes = verificacionesDe(s.tipo).filter((v) => !(s.verificacion || {})[v.clave]);
  if (pendientes.length) return res.status(400).json({ error: `Falta revisar: ${pendientes.map((v) => v.texto).join(", ")}` });
  const nueva = await prisma.solicitudCelular.update({
    where: { id: s.id }, data: { estado: "aprobada", revisadaPorId: req.usuario.sub, revisadaEn: new Date() }, include: INCLUIR,
  });
  res.json(presentar(nueva, req.usuario));
});

// Denegar con motivo: le llega al regional en la campana
router.post("/:id/denegar", async (req, res) => {
  const s = await paraRevisar(req, res);
  if (!s) return;
  if (!["enviada", "aprobada"].includes(s.estado)) return res.status(400).json({ error: "Esta solicitud ya no se puede denegar" });
  const motivo = MOTIVOS_DENEGACION.includes(req.body?.motivo) ? req.body.motivo : null;
  const comentario = texto(req.body?.comentario, 300);
  if (!motivo) return res.status(400).json({ error: "Elige el motivo" });
  if (motivo === "Otro" && !comentario) return res.status(400).json({ error: "Escribe el motivo" });
  const [nueva] = await prisma.$transaction([
    prisma.solicitudCelular.update({
      where: { id: s.id },
      data: { estado: "denegada", motivoDenegacion: motivo, comentarioDenegacion: comentario, revisadaPorId: req.usuario.sub, revisadaEn: new Date() },
      include: INCLUIR,
    }),
    prisma.notificacion.create({
      data: {
        usuarioId: s.creadoPorId,
        titulo: "Solicitud de celular denegada",
        mensaje: `${s.usuarioCorreo} (ticket ${s.ticket}): ${motivo}${comentario ? `. ${comentario}` : ""}. Corrígela y envíala de nuevo.`,
        enlace: `/celulares/${s.id}`,
      },
    }),
  ]);
  res.json(presentar(nueva, req.usuario));
});

// Deshacer: vuelve a "enviada" (por si se aprobó o denegó por error, antes del lote)
router.post("/:id/reabrir", async (req, res) => {
  const s = await paraRevisar(req, res);
  if (!s) return;
  if (!["aprobada", "denegada"].includes(s.estado) || s.loteId) return res.status(400).json({ error: "Esta solicitud ya no se puede reabrir" });
  const nueva = await prisma.solicitudCelular.update({
    where: { id: s.id }, data: { estado: "enviada", motivoDenegacion: null, comentarioDenegacion: null, revisadaPorId: null, revisadaEn: null }, include: INCLUIR,
  });
  res.json(presentar(nueva, req.usuario));
});

// ---------- Colaboración TI ----------
// Marca un celular como despachado a su regional, con la guía
router.post("/:id/despachar", async (req, res) => {
  const u = req.usuario;
  if (!esColaboracion(u) && !esGestor(u)) return res.status(403).json({ error: "Solo Colaboración TI despacha" });
  const s = await buscar(u, Number(req.params.id));
  if (!s) return res.status(404).json({ error: "Solicitud no encontrada" });
  if (s.estado !== "en_lote") return res.status(400).json({ error: "Solo se despachan las solicitudes de un lote" });
  const guia = texto(req.body?.guia, 40);
  if (!guia) return res.status(400).json({ error: "Escribe la guía" });
  const [nueva] = await prisma.$transaction([
    prisma.solicitudCelular.update({ where: { id: s.id }, data: { estado: "despachada", guiaDespacho: guia, despachadaEn: new Date() }, include: INCLUIR }),
    prisma.notificacion.create({
      data: {
        usuarioId: s.creadoPorId, titulo: "Celular despachado",
        mensaje: `El celular de ${s.usuarioCorreo} va en camino con la guía ${guia}.`, enlace: `/celulares/${s.id}`,
      },
    }),
  ]);
  res.json(presentar(nueva, u));
});

export default router;