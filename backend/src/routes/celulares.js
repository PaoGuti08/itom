import { revisionDe, nombreRevision } from "../lib/festivos.js";
import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requiereSesion } from "../lib/auth.js";
import { filtroRegional } from "../lib/alcance.js";
import { normalizar, leerFecha } from "../lib/despachos.js";
import {
  TIPOS, ACTIVACIONES, CON_EQUIPO_ANTERIOR, DIAGNOSTICOS, MOTIVOS_DENEGACION,
  GAMAS, gamaSugerida, soportesDe, verificacionesDe, faltantes, nombreLote, hoyColombia, inicioSemana, enmascarar,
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
  lote: { select: { id: true, nombre: true, creadoEn: true } },
  cargoEmpresa: { select: { id: true, nombre: true, area: true, gama: true } },
  despachoItem: {
    select: { id: true, despachoId: true, serial: true, imei: true, finGarantia: true, estado: true, modelo: { select: { modelo: true } } },
  },
};

// Cómo sale una solicitud hacia las pantallas
function presentar(s, u) {
  return {
    ...s,
    cedula: veCedula(u, s) ? s.cedula : enmascarar(s.cedula),
    esMia: s.creadoPorId === u.sub, // solo quien la creó la edita y la envía
    tipoTexto: s.tipo ? (s.deuda ? "Deuda" : TIPOS[s.tipo]) : null, // es ingreso o es deuda
    activacionTexto: s.tipoActivacion ? ACTIVACIONES[s.tipoActivacion] : null,
    soportesLista: s.tipo ? soportesDe(s.tipo, s.garantiaVigente) : [],
    verificacionesLista: s.tipo ? verificacionesDe(s.tipo) : [],
    faltantes: faltantes(s),
    despuesDelCierre: s.fechaEnvio ? s.fechaEnvio >= inicioSemana() : false,
    // Colaboración TI: sus checks completos y el celular nuevo alistado
    revisadaTi: s.tipo ? verificacionesDe(s.tipo).every((v) => (s.verificacionTi || {})[v.clave]) : false,
    alistado: Boolean(s.modeloNuevo && s.serialNuevo && s.imeiNuevo && s.finGarantiaNuevo),
    // Gama del celular según el cargo. Sin cargo de la lista no hay gama: la gestora crea el cargo antes de aprobar.
    gama: s.cargoEmpresa?.gama ?? null,
    gamaTexto: s.cargoEmpresa ? GAMAS[s.cargoEmpresa.gama] : null,
    cargoPorCrear: Boolean(s.cargo) && !s.cargoId,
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
    // El cargo sale de la lista (cargoId). Si es nuevo, el regional lo escribe y la gestora lo crea al revisar.
    cargoNuevo: b.cargoNuevo === true,
    cargoId: b.cargoNuevo !== true && Number.isInteger(b.cargoId) ? b.cargoId : null,
    cargo: b.cargoNuevo === true ? texto(b.cargo, 80) : null,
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

// Completa el cargo: el nombre del de la lista, o el de la lista si el "nuevo" ya existe con ese nombre
async function conCargo(datos) {
  if (datos.cargoId) {
    const c = await prisma.cargoEmpresa.findUnique({ where: { id: datos.cargoId }, select: { nombre: true } });
    return c ? { ...datos, cargo: c.nombre } : { ...datos, cargoId: null };
  }
  if (datos.cargoNuevo && datos.cargo) {
    const igual = await cargoConNombre(prisma, datos.cargo);
    if (igual) return { ...datos, cargoNuevo: false, cargoId: igual.id, cargo: igual.nombre };
  }
  return datos;
}
async function cargoConNombre(db, nombre) {
  const todos = await db.cargoEmpresa.findMany({ select: { id: true, nombre: true } });
  return todos.find((c) => normalizar(c.nombre) === normalizar(nombre)) ?? null;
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
    cargos: await prisma.cargoEmpresa.findMany({ select: { id: true, nombre: true, area: true }, orderBy: [{ area: "asc" }, { nombre: "asc" }] }),
  });
});

// ---------- Cargos y gamas (la gestora) ----------
const ESTADOS_ABIERTOS = ["borrador", "enviada", "denegada"];

router.get("/cargos", async (req, res) => {
  if (!esGestor(req.usuario)) return res.status(403).json({ error: "Solo la gestora administra los cargos" });
  const [cargos, sinCargo] = await Promise.all([
    prisma.cargoEmpresa.findMany({ orderBy: [{ area: "asc" }, { nombre: "asc" }], include: { _count: { select: { solicitudes: true } } } }),
    // Cargos nuevos que escribieron los regionales en solicitudes enviadas
    prisma.solicitudCelular.findMany({ where: { estado: "enviada", cargoId: null, cargo: { not: null } }, select: { cargo: true, regional: { select: { abreviacion: true } } } }),
  ]);
  const porCrear = new Map();
  for (const s of sinCargo) {
    const p = porCrear.get(s.cargo) ?? { texto: s.cargo, sugerida: gamaSugerida(s.cargo), solicitudes: 0, regionales: new Set() };
    p.solicitudes += 1;
    if (s.regional) p.regionales.add(s.regional.abreviacion);
    porCrear.set(s.cargo, p);
  }
  res.json({
    gamas: GAMAS,
    cargos: cargos.map(({ _count, ...c }) => ({ ...c, solicitudes: _count.solicitudes })),
    porCrear: [...porCrear.values()].map((p) => ({ ...p, regionales: [...p.regionales].sort() })),
  });
});

function datosDelCargo(b) {
  const nombre = texto(b.nombre, 80)?.replace(/\s+/g, " ") ?? null;
  const area = texto(b.area, 60)?.replace(/\s+/g, " ") ?? null;
  if (!nombre) return { error: "Escribe el nombre del cargo" };
  if (!area) return { error: "Escribe el área del cargo" };
  // Sin gama elegida, ITOM usa la de la matriz según cómo empieza el cargo
  const gama = Object.hasOwn(GAMAS, b.gama) ? b.gama : gamaSugerida(nombre);
  return { nombre, area, gama };
}

// Pasa las solicitudes que traían ese cargo escrito a mano al cargo de la lista
const asignarPendientes = (tx, desde, cargo) =>
  tx.solicitudCelular.updateMany({
    where: { cargoId: null, cargo: desde, estado: { in: ESTADOS_ABIERTOS } },
    data: { cargoId: cargo.id, cargo: cargo.nombre },
  });

// Crear: { nombre, area, gama, desde } — "desde" es el cargo nuevo que escribió el regional
router.post("/cargos", async (req, res) => {
  if (!esGestor(req.usuario)) return res.status(403).json({ error: "Solo la gestora administra los cargos" });
  const d = datosDelCargo(req.body || {});
  if (d.error) return res.status(400).json({ error: d.error });
  if (await cargoConNombre(prisma, d.nombre)) return res.status(400).json({ error: "Ese cargo ya está en la lista" });
  const desde = texto(req.body?.desde, 80);
  const cargo = await prisma.$transaction(async (tx) => {
    const c = await tx.cargoEmpresa.create({ data: d });
    if (desde) await asignarPendientes(tx, desde, c);
    return c;
  });
  res.status(201).json(cargo);
});

// El cargo nuevo ya estaba en la lista con otro nombre: { desde, cargoId }
router.post("/cargos/asignar", async (req, res) => {
  if (!esGestor(req.usuario)) return res.status(403).json({ error: "Solo la gestora administra los cargos" });
  const desde = texto(req.body?.desde, 80);
  const cargo = Number.isInteger(req.body?.cargoId) ? await prisma.cargoEmpresa.findUnique({ where: { id: req.body.cargoId } }) : null;
  if (!desde || !cargo) return res.status(400).json({ error: "Elige el cargo de la lista" });
  const r = await asignarPendientes(prisma, desde, cargo);
  res.json({ asignadas: r.count });
});

router.put("/cargos/:id", async (req, res) => {
  if (!esGestor(req.usuario)) return res.status(403).json({ error: "Solo la gestora administra los cargos" });
  const id = Number(req.params.id);
  const d = datosDelCargo(req.body || {});
  if (d.error) return res.status(400).json({ error: d.error });
  const igual = await cargoConNombre(prisma, d.nombre);
  if (igual && igual.id !== id) return res.status(400).json({ error: "Ya hay otro cargo con ese nombre" });
  const cargo = await prisma.$transaction(async (tx) => {
    const c = await tx.cargoEmpresa.update({ where: { id }, data: d });
    // Las solicitudes guardan el nombre del cargo: se actualiza en las que aún no salen
    await tx.solicitudCelular.updateMany({ where: { cargoId: id, estado: { in: [...ESTADOS_ABIERTOS, "aprobada", "en_lote"] } }, data: { cargo: c.nombre } });
    return c;
  });
  res.json(cargo);
});

// Borrar: solo si ninguna solicitud lo usa
router.delete("/cargos/:id", async (req, res) => {
  if (!esGestor(req.usuario)) return res.status(403).json({ error: "Solo la gestora administra los cargos" });
  const id = Number(req.params.id);
  if (await prisma.solicitudCelular.count({ where: { cargoId: id } })) {
    return res.status(400).json({ error: "Hay solicitudes con este cargo: no se puede borrar" });
  }
  await prisma.cargoEmpresa.delete({ where: { id } });
  res.json({ ok: true });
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

// ---------- Aprobadas, por revisión semanal ----------
// Se agrupan por el día de la revisión en que entraron: el lunes, o el martes si ese lunes es festivo
// (no por mes, como las compras).
router.get("/aprobadas", async (req, res) => {
  const u = req.usuario;
  let where = { estado: { in: ["aprobada", "en_lote", "despachada"] } };
  if (REGIONALES.includes(u.rol)) where = { ...where, ...(await filtroRegional(u.sub)) };
  else if (!esGestor(u) && !esColaboracion(u)) return res.status(403).json({ error: "No tiene permiso para ver solicitudes de celulares" });
  const lista = await prisma.solicitudCelular.findMany({ where, include: INCLUIR, orderBy: [{ fechaEnvio: "desc" }] });
  const grupos = new Map();
  for (const s of lista) {
    const dia = revisionDe(s.fechaEnvio ?? s.revisadaEn ?? s.creadaEn);
    const clave = dia.toISOString().slice(0, 10);
    if (!grupos.has(clave)) grupos.set(clave, { fecha: clave, nombre: nombreRevision(dia), festivo: dia.getUTCDay() === 2, solicitudes: [] });
    grupos.get(clave).solicitudes.push(presentar(s, u));
  }
  res.json([...grupos.values()].sort((a, b) => b.fecha.localeCompare(a.fecha)));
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
  res.json(previas.map((s) => ({ id: s.id, tipoTexto: s.deuda ? "Deuda" : TIPOS[s.tipo], estado: s.estado, fechaEnvio: s.fechaEnvio, regional: s.regional?.abreviacion, lote: s.lote?.nombre ?? null })));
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
    ...l,
    total: solicitudes.filter((s) => s.estado !== "denegada").length, // las rechazadas por Colaboración TI no cuentan
    despachadas: solicitudes.filter((s) => s.estado === "despachada").length,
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
  // Modelos de celular con gama: Colaboración TI elige entre los de la gama de cada cargo
  const tipo = await tipoCelular(prisma);
  const modelos = tipo
    ? await prisma.modeloEquipo.findMany({ where: { tipoId: tipo.id, gama: { not: null } }, select: { modelo: true, gama: true }, orderBy: { modelo: "asc" } })
    : [];
  res.json({ ...lote, gamas: GAMAS, modelos, solicitudes: lote.solicitudes.map((s) => presentar(s, u)) });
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
  const datos = await conCargo(datosDelFormulario(req.body || {}));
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
  const datos = await conCargo(datosDelFormulario(req.body || {}));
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
    data: {
      estado: "enviada", fechaEnvio: new Date(), motivoDenegacion: null, comentarioDenegacion: null, verificacion: {}, revisadaPorId: null, revisadaEn: null,
      // Si la rechazó Colaboración TI, sale de ese lote y vuelve a empezar la revisión
      loteId: null, verificacionTi: {}, modeloNuevo: null, serialNuevo: null, imeiNuevo: null, finGarantiaNuevo: null,
    },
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
  if (!s.cargoId) return res.status(400).json({ error: `El cargo "${s.cargo}" es nuevo: créalo en Cargos y gamas antes de aprobar` });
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
// Colaboración TI repite la revisión de soportes, alista cada celular con sus datos
// y despacha por regional: todos los celulares listos de una regional salen con una sola guía.

// El tipo de equipo de los celulares en el catálogo ("Celular", "Celulares", "Teléfono móvil"...)
async function tipoCelular(db) {
  const tipos = await db.tipoEquipo.findMany({ select: { id: true, nombre: true } });
  return tipos.find((t) => /CELULAR|MOVIL|SMARTPHONE/.test(normalizar(t.nombre))) ?? null;
}

async function paraColaboracion(req, res) {
  if (!esColaboracion(req.usuario)) { res.status(403).json({ error: "Solo Colaboración TI hace este paso" }); return null; }
  const s = await buscar(req.usuario, Number(req.params.id));
  if (!s) { res.status(404).json({ error: "Solicitud no encontrada" }); return null; }
  return s;
}

// Sus checks de soportes: los mismos de la gestora
router.put("/:id/verificacion-ti", async (req, res) => {
  const s = await paraColaboracion(req, res);
  if (!s) return;
  if (s.estado !== "en_lote") return res.status(400).json({ error: "Solo se revisan las solicitudes por despachar" });
  const { clave, valor } = req.body || {};
  if (!verificacionesDe(s.tipo).some((v) => v.clave === clave)) return res.status(400).json({ error: "Revisión no válida para este tipo" });
  const nueva = await prisma.solicitudCelular.update({
    where: { id: s.id },
    data: { verificacionTi: { ...(s.verificacionTi || {}), [clave]: valor === true } },
    include: INCLUIR,
  });
  res.json(presentar(nueva, req.usuario));
});

// Alista el celular nuevo: modelo, serial, IMEI y fin de garantía (pasan al activo cuando la regional lo recibe).
// También corrige esos datos después de despachar, mientras la regional no lo haya recibido.
router.put("/:id/alistar", async (req, res) => {
  const s = await paraColaboracion(req, res);
  if (!s) return;
  if (!["en_lote", "despachada"].includes(s.estado)) return res.status(400).json({ error: "Solo se alistan las solicitudes de un lote" });
  if (s.despachoItem && s.despachoItem.estado !== "pendiente") {
    return res.status(400).json({ error: "La regional ya recibió este celular; corrige los datos en el activo" });
  }
  const b = req.body || {};
  const modelo = texto(b.modelo, 60)?.toUpperCase();
  const serial = normalizar(b.serial).replace(/ /g, "");
  const imei = String(b.imei ?? "").replace(/\s/g, "");
  const finGarantia = leerFecha(b.finGarantia);
  if (!modelo) return res.status(400).json({ error: "Elige el modelo del celular" });
  if (!serial) return res.status(400).json({ error: "Escribe el serial del celular" });
  if (serial.length > 40) return res.status(400).json({ error: "El serial es demasiado largo" });
  if (!/^\d{15}$/.test(imei)) return res.status(400).json({ error: "El IMEI debe tener 15 dígitos" });
  if (!finGarantia) return res.status(400).json({ error: "Escribe la fecha de fin de garantía" });
  if (finGarantia < hoyColombia()) return res.status(400).json({ error: "La garantía ya terminó: revisa la fecha" });

  // El modelo debe ser de la gama del cargo
  const tipo = await tipoCelular(prisma);
  const delCatalogo = tipo ? await prisma.modeloEquipo.findFirst({ where: { tipoId: tipo.id, modelo, gama: { not: null } }, select: { gama: true } }) : null;
  if (!delCatalogo) return res.status(400).json({ error: "Elige un modelo de la lista" });
  if (s.cargoEmpresa && delCatalogo.gama !== s.cargoEmpresa.gama) {
    return res.status(400).json({ error: `Ese modelo no es de gama ${GAMAS[s.cargoEmpresa.gama].toLowerCase()}, la del cargo ${s.cargo}` });
  }

  // El serial y el IMEI no pueden ser de un activo, de otro despacho en camino ni de otro celular alistado
  const otroItem = s.despachoItemId ? { NOT: { id: s.despachoItemId } } : {};
  const [activo, enCamino, alistado] = await Promise.all([
    prisma.activo.findFirst({ where: { OR: [{ serial }, { imei }] }, select: { serial: true } }),
    prisma.despachoItem.findFirst({ where: { estado: "pendiente", ...otroItem, OR: [{ serial }, { imei }] }, select: { serial: true } }),
    prisma.solicitudCelular.findFirst({
      where: { id: { not: s.id }, estado: "en_lote", OR: [{ serialNuevo: serial }, { imeiNuevo: imei }] },
      select: { serialNuevo: true, usuarioCorreo: true },
    }),
  ]);
  if (activo) return res.status(400).json({ error: activo.serial === serial ? "Ya existe un activo con ese serial" : "Ya existe un activo con ese IMEI" });
  if (enCamino) return res.status(400).json({ error: enCamino.serial === serial ? "Ese serial ya va en otro despacho" : "Ese IMEI ya va en otro despacho" });
  if (alistado) return res.status(400).json({ error: `${alistado.serialNuevo === serial ? "Ese serial" : "Ese IMEI"} ya está alistado para ${alistado.usuarioCorreo}` });

  const datos = { modeloNuevo: modelo, serialNuevo: serial, imeiNuevo: imei, finGarantiaNuevo: finGarantia };
  const nueva = await prisma.$transaction(async (tx) => {
    // Ya despachado: corrige también el equipo en Despachos
    if (s.despachoItem) {
      const modeloId = await modeloDeCelular(tx, modelo);
      await tx.despachoItem.update({ where: { id: s.despachoItem.id }, data: { modeloId, serial, imei, finGarantia } });
    }
    return tx.solicitudCelular.update({ where: { id: s.id }, data: datos, include: INCLUIR });
  });
  res.json(presentar(nueva, req.usuario));
});

// Rechazar: si a Colaboración TI le falta un soporte, la solicitud vuelve al regional con el motivo
// y les llega el aviso al regional y a la gestora
router.post("/:id/rechazar", async (req, res) => {
  const s = await paraColaboracion(req, res);
  if (!s) return;
  if (s.estado !== "en_lote") return res.status(400).json({ error: "Solo se rechazan las solicitudes por despachar" });
  const motivo = MOTIVOS_DENEGACION.includes(req.body?.motivo) ? req.body.motivo : null;
  const comentario = texto(req.body?.comentario, 300);
  if (!motivo) return res.status(400).json({ error: "Elige el motivo" });
  if (motivo === "Otro" && !comentario) return res.status(400).json({ error: "Escribe el motivo" });
  const para = s.usuarioCorreo ?? `el área ${s.areaNombre}`;
  const detalle = `${motivo}${comentario ? `. ${comentario}` : ""}`;
  const gestoras = await prisma.usuario.findMany({ where: { rol: "gestor", activo: true }, select: { id: true } });
  const [nueva] = await prisma.$transaction([
    prisma.solicitudCelular.update({
      where: { id: s.id },
      data: { estado: "denegada", motivoDenegacion: motivo, comentarioDenegacion: comentario, revisadaPorId: req.usuario.sub, revisadaEn: new Date() },
      include: INCLUIR,
    }),
    prisma.notificacion.create({
      data: {
        usuarioId: s.creadoPorId, titulo: "Colaboración TI rechazó una solicitud de celular",
        mensaje: `${para} (ticket ${s.ticket}): ${detalle}. Corrígela y envíala de nuevo.`, enlace: `/celulares/${s.id}`,
      },
    }),
    prisma.notificacion.createMany({
      data: gestoras.filter((g) => g.id !== s.creadoPorId).map((g) => ({
        usuarioId: g.id, titulo: "Colaboración TI rechazó una solicitud de celular",
        mensaje: `${para} (ticket ${s.ticket}, ${s.lote?.nombre}): ${detalle}.`, enlace: `/celulares/${s.id}`,
      })),
    }),
  ]);
  res.json(presentar(nueva, req.usuario));
});

// El modelo del catálogo con ese nombre, o uno nuevo
async function modeloDeCelular(tx, nombre) {
  const tipo = (await tipoCelular(tx)) ?? (await tx.tipoEquipo.create({ data: { nombre: "Celular" } }));
  const modelos = await tx.modeloEquipo.findMany({ where: { tipoId: tipo.id }, select: { id: true, modelo: true } });
  return modelos.find((m) => normalizar(m.modelo) === normalizar(nombre))?.id
    ?? (await tx.modeloEquipo.create({ data: { tipoId: tipo.id, modelo: nombre } })).id;
}

// Despacha una regional del lote con una guía: salen todos sus celulares revisados y alistados.
// Quedan en Despachos y se vuelven activos cuando la regional confirma la recepción.
router.post("/lotes/:id/despachar", async (req, res) => {
  const u = req.usuario;
  if (!esColaboracion(u)) return res.status(403).json({ error: "Solo Colaboración TI despacha" });
  const loteId = Number(req.params.id);
  const regionalId = Number(req.body?.regionalId);
  const guia = texto(req.body?.guia, 40)?.toUpperCase();
  if (!guia) return res.status(400).json({ error: "Escribe la guía" });

  const enLote = await prisma.solicitudCelular.findMany({ where: { loteId, regionalId, estado: "en_lote" }, include: INCLUIR });
  const listos = enLote.map((s) => presentar(s, u)).filter((s) => s.revisadaTi && s.alistado);
  if (!listos.length) return res.status(400).json({ error: "No hay celulares listos: revisa los soportes y alista cada celular" });

  const cedi = await prisma.sede.findFirst({ where: { regionalId, tipo: "cedi" }, select: { id: true } });
  if (!cedi) return res.status(400).json({ error: "La regional no tiene CEDI registrado; pídele a la gestora que lo cree" });
  const otro = await prisma.despacho.findUnique({ where: { regionalId_guia: { regionalId, guia } }, select: { origen: true } });
  if (otro && otro.origen !== "colaboracion_ti") return res.status(400).json({ error: "Esa guía ya está registrada en otro despacho de la regional" });

  const despacho = await prisma.$transaction(async (tx) => {
    // Si ya salieron celulares con esta guía (por ejemplo, se completó el stock), van en el mismo despacho
    const d = await tx.despacho.upsert({
      where: { regionalId_guia: { regionalId, guia } },
      update: {},
      create: { guia, fechaDespacho: hoyColombia(), origen: "colaboracion_ti", regionalId, sedeId: cedi.id, creadoPorId: u.sub },
      include: { regional: { select: { abreviacion: true } } },
    });
    for (const s of listos) {
      const item = await tx.despachoItem.create({
        data: {
          despachoId: d.id, modeloId: await modeloDeCelular(tx, s.modeloNuevo),
          serial: s.serialNuevo, imei: s.imeiNuevo, finGarantia: s.finGarantiaNuevo,
        },
      });
      await tx.solicitudCelular.update({
        where: { id: s.id },
        data: { estado: "despachada", guiaDespacho: guia, despachadaEn: new Date(), despachoItemId: item.id },
      });
    }
    // Un aviso por persona que pidió, con cuántos de sus celulares van en esta guía
    const porCreador = new Map();
    for (const s of listos) porCreador.set(s.creadoPorId, (porCreador.get(s.creadoPorId) ?? 0) + 1);
    await tx.notificacion.createMany({
      data: [...porCreador].map(([usuarioId, n]) => ({
        usuarioId, titulo: "Celulares despachados",
        mensaje: `${n === 1 ? "1 celular va" : `${n} celulares van`} en camino a ${d.regional.abreviacion} con la guía ${guia}. Cuando lleguen, confirma la recepción en Despachos.`,
        enlace: `/despachos/${d.id}`,
      })),
    });
    return d;
  });
  res.json({ despachados: listos.length, despachoId: despacho.id, guia });
});

export default router;