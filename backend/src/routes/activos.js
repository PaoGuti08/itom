import express, { Router } from "express";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { prisma } from "../lib/prisma.js";
import { requiereSesion, requiereRol } from "../lib/auth.js";
import { filtroRegional, puedeUsarRegional } from "../lib/alcance.js";
import { resolverDestino, texto, fechaCorta, fechaMovimiento } from "../lib/destino.js";

const router = Router();
router.use(requiereSesion, requiereRol("gestor", "analista", "coordinador", "subgerencia", "colaboracion_ti"));

// Solo estos roles registran entradas y movimientos; los demás solo consultan
const puedeRegistrar = requiereRol("gestor", "analista", "coordinador");

// Actas de entrega en PDF (RF21): se guardan fuera de la base, en una carpeta del servidor
const ACTAS = path.resolve(process.env.ARCHIVOS_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), "../../archivos"), "actas");
const MAX_ACTA = 5 * 1024 * 1024;

// Estado que queda según el destino: en una sede está en bodega; en tienda o rodamiento, asignado
const estadoSegunDestino = (campos) => (campos.tipoUbicacion === "sede" ? "bodega" : "asignado");

// Qué movimientos se permiten según el estado actual del activo
const REGLAS = {
  asignacion: { nombre: "una asignación", desde: ["bodega"], conDestino: true },
  traslado: { nombre: "un traslado", desde: ["bodega", "asignado"], conDestino: true },
  envio_reparacion: { nombre: "un envío a reparación", desde: ["bodega", "asignado"], conDestino: false, estado: "en_reparacion" },
  retorno_reparacion: { nombre: "un retorno de reparación", desde: ["en_reparacion"], conDestino: true },
  retiro: { nombre: "un retiro", desde: ["bodega", "asignado", "en_reparacion"], conDestino: false, estado: "retirado" },
};
const ESTADO = { bodega: "en bodega", asignado: "asignado", en_reparacion: "en reparación", retirado: "retirado" };

// Dónde está registrado un activo, para decirlo en el mensaje de dato repetido (RF02)
async function dondeEsta(where) {
  const a = await prisma.activo.findFirst({
    where,
    select: {
      serial: true, tipoUbicacion: true, responsable: true,
      tienda: { select: { codigoTienda: true, nombre: true } },
      sede: { select: { nombre: true } },
      regional: { select: { abreviacion: true } },
    },
  });
  if (!a) return "";
  const lugar = a.tienda ? `la tienda ${a.tienda.codigoTienda} · ${a.tienda.nombre}`
    : a.sede ? a.sede.nombre
    : a.responsable ? `rodamiento con ${a.responsable}` : "sin ubicación";
  return ` (serial ${a.serial}, en ${lugar}${a.regional ? `, regional ${a.regional.abreviacion}` : ""})`;
}

// Traduce los errores de dato repetido de la base a un mensaje claro
async function mensajeRepetido(e, datos) {
  const campo = String(e.meta?.target || "");
  if (campo.includes("serial")) return `Ya existe un activo con ese serial${await dondeEsta({ serial: datos.serial })}`;
  if (campo.includes("imei")) return `Ya existe un activo con ese IMEI${await dondeEsta({ imei: datos.imei })}`;
  if (campo.includes("activo_fijo")) return `Ya existe un activo con ese activo fijo${await dondeEsta({ activoFijo: datos.activoFijo })}`;
  return "Dato repetido";
}

const resumen = {
  id: true, serial: true, imei: true, activoFijo: true, estado: true, tipoUbicacion: true, responsable: true,
  modelo: { select: { modelo: true, descripcion: true, tipo: { select: { nombre: true } } } },
  tienda: { select: { codigoTienda: true, nombre: true } },
  sede: { select: { nombre: true } },
  regional: { select: { abreviacion: true } },
};

// GET /api/activos?tipo=&estado=&regional=&pagina=  (los activos que el usuario puede ver, por páginas)
// Es la segunda forma de buscar: recorrer la lista con filtros en vez de escribir un serial
const POR_PAGINA = 25;
const ESTADOS = ["bodega", "asignado", "en_reparacion", "retirado"];
router.get("/", async (req, res) => {
  const pagina = Math.max(1, Number.parseInt(req.query.pagina, 10) || 1);
  const tipo = Number.parseInt(req.query.tipo, 10);
  const regional = Number.parseInt(req.query.regional, 10);
  const estado = String(req.query.estado || "");
  if (estado && !ESTADOS.includes(estado)) return res.status(400).json({ error: "Estado no válido" });
  const alcance = await filtroRegional(req.usuario.sub);
  const where = {
    ...alcance,
    ...(Number.isInteger(regional) && { AND: [{ regionalId: regional }] }),
    ...(Number.isInteger(tipo) && { modelo: { tipoId: tipo } }),
    ...(estado ? { estado } : { estado: { not: "retirado" } }),
  };
  const [total, activos] = await Promise.all([
    prisma.activo.count({ where }),
    prisma.activo.findMany({ where, select: resumen, orderBy: [{ actualizadoEn: "desc" }, { id: "desc" }], skip: (pagina - 1) * POR_PAGINA, take: POR_PAGINA }),
  ]);
  res.json({ total, pagina, porPagina: POR_PAGINA, activos });
});

// GET /api/activos/buscar?q=texto
router.get("/buscar", async (req, res) => {
  const q = String(req.query.q || "").trim();
  if (q.length < 3) {
    return res.status(400).json({ error: "Escriba al menos 3 caracteres" });
  }
  const contiene = { contains: q, mode: "insensitive" };
  const activos = await prisma.activo.findMany({
    where: {
      ...(await filtroRegional(req.usuario.sub)),
      OR: [
        { serial: contiene },
        { imei: contiene },
        { activoFijo: contiene },
        { responsable: contiene },
        { ultimoLoginUsuario: contiene },
        { tienda: { codigoTienda: contiene } },
      ],
    },
    select: resumen,
    orderBy: { serial: "asc" },
    take: 50,
  });
  res.json(activos);
});

// POST /api/activos  (registrar entrada)
router.post("/", puedeRegistrar, async (req, res) => {
  const b = req.body;
  const serial = texto(b.serial)?.toUpperCase().replace(/\s/g, "");
  const imei = texto(b.imei);
  const activoFijo = texto(b.activoFijo);
  const modeloId = Number(b.modeloId);

  if (!serial) return res.status(400).json({ error: "El serial es obligatorio" });
  if (!texto(b.ticket)) return res.status(400).json({ error: "El ticket es obligatorio (RN03)" });
  if (imei && !/^\d{15}$/.test(imei)) return res.status(400).json({ error: "El IMEI debe tener 15 dígitos" });
  const modelo = Number.isInteger(modeloId) && (await prisma.modeloEquipo.findUnique({ where: { id: modeloId } }));
  if (!modelo) return res.status(400).json({ error: "Seleccione un modelo válido" });

  const fechas = {};
  for (const campo of ["fechaCompra", "inicioGarantia", "finGarantia", "finLeasing"]) {
    fechas[campo] = fechaCorta(b[campo]);
    if (fechas[campo] === undefined) return res.status(400).json({ error: `Fecha no válida en ${campo}` });
  }

  const fecha = fechaMovimiento(b.fecha);
  if (!fecha) return res.status(400).json({ error: "La fecha de llegada no es válida o es futura" });

  const d = await resolverDestino(b.destino);
  if (d.error) return res.status(400).json({ error: d.error });
  if (!(await puedeUsarRegional(req.usuario.sub, d.regionalId))) {
    return res.status(403).json({ error: "No puede registrar entradas en esa regional" });
  }

  try {
    const activo = await prisma.activo.create({
      data: {
        serial, imei, activoFijo, modeloId, ...fechas,
        origen: "caja_menor", // las compras centrales entran por despacho y recepción
        ...d.campos,
        estado: estadoSegunDestino(d.campos),
        regionalId: d.regionalId,
        observaciones: texto(b.observaciones),
        movimientos: {
          create: {
            tipo: "entrada",
            fecha,
            tiendaDestinoId: d.campos.tiendaId,
            sedeDestinoId: d.campos.sedeId,
            responsableNuevo: d.campos.responsable,
            regionalDestinoId: d.regionalId,
            ticket: texto(b.ticket),
            observaciones: texto(b.observaciones),
            usuarioId: req.usuario.sub,
          },
        },
      },
      select: { id: true, serial: true },
    });
    res.status(201).json(activo);
  } catch (e) {
    if (e.code === "P2002") return res.status(409).json({ error: await mensajeRepetido(e, { serial, imei, activoFijo }) });
    throw e;
  }
});

// POST /api/activos/:id/movimientos  (asignación, traslado, reparación, retiro)
router.post("/:id/movimientos", puedeRegistrar, async (req, res) => {
  const id = Number(req.params.id);
  const { tipo } = req.body;
  const regla = REGLAS[tipo];
  if (!regla) return res.status(400).json({ error: `Tipo de movimiento no válido. Use: ${Object.keys(REGLAS).join(", ")}` });
  if (!texto(req.body.ticket)) return res.status(400).json({ error: "El ticket es obligatorio (RN03)" });

  const fecha = fechaMovimiento(req.body.fecha);
  if (!fecha) return res.status(400).json({ error: "La fecha no es válida o es futura" });

  const activo = await prisma.activo.findFirst({ where: { id, ...(await filtroRegional(req.usuario.sub)) } });
  if (!activo) return res.status(404).json({ error: "Activo no encontrado" });
  if (!regla.desde.includes(activo.estado)) {
    return res.status(400).json({ error: `No se puede registrar ${regla.nombre} de un activo ${ESTADO[activo.estado]}` });
  }

  // El historial debe quedar en orden: no se registra antes del último movimiento
  const ultimo = await prisma.movimiento.findFirst({ where: { activoId: id }, orderBy: { fecha: "desc" } });
  if (ultimo && fecha < ultimo.fecha) {
    return res.status(400).json({ error: "La fecha no puede ser anterior al último movimiento del activo" });
  }

  // Lo que cambia en el activo
  let cambios = { estado: regla.estado };
  let regionalDestinoId = activo.regionalId;
  if (regla.conDestino) {
    const d = await resolverDestino(req.body.destino, activo.regionalId);
    if (d.error) return res.status(400).json({ error: d.error });
    if (tipo === "asignacion" && d.campos.tipoUbicacion === "sede") {
      return res.status(400).json({ error: "La asignación es a una tienda o a una persona (rodamiento)" });
    }
    const mismoLugar =
      d.campos.tipoUbicacion === activo.tipoUbicacion &&
      d.campos.tiendaId === activo.tiendaId &&
      d.campos.sedeId === activo.sedeId &&
      d.campos.responsable === activo.responsable;
    if (mismoLugar && tipo !== "retorno_reparacion") {
      return res.status(400).json({ error: "El destino es el mismo lugar donde ya está el activo" });
    }
    cambios = { ...d.campos, estado: estadoSegunDestino(d.campos), regionalId: d.regionalId };
    regionalDestinoId = d.regionalId;
  }

  // El activo y su movimiento se guardan juntos: o quedan los dos o ninguno
  const [, movimiento] = await prisma.$transaction([
    prisma.activo.update({ where: { id }, data: cambios }),
    prisma.movimiento.create({
      data: {
        activoId: id,
        tipo,
        fecha,
        tiendaOrigenId: activo.tiendaId,
        sedeOrigenId: activo.sedeId,
        tiendaDestinoId: regla.conDestino ? cambios.tiendaId : null,
        sedeDestinoId: regla.conDestino ? cambios.sedeId : null,
        responsableAnterior: activo.responsable,
        responsableNuevo: regla.conDestino ? cambios.responsable : null,
        regionalOrigenId: activo.regionalId,
        regionalDestinoId,
        ticket: texto(req.body.ticket),
        observaciones: texto(req.body.observaciones),
        usuarioId: req.usuario.sub,
      },
    }),
  ]);
  res.status(201).json({ mensaje: "Movimiento registrado", id: movimiento.id });
});

// Movimiento de un activo que el usuario puede ver
async function movimientoVisible(req) {
  const activo = await prisma.activo.findFirst({ where: { id: Number(req.params.id), ...(await filtroRegional(req.usuario.sub)) }, select: { id: true, serial: true } });
  if (!activo) return null;
  const mov = await prisma.movimiento.findFirst({ where: { id: Number(req.params.mov), activoId: activo.id } });
  return mov && { activo, mov };
}

// PUT /api/activos/:id/movimientos/:mov/acta  (cuerpo: el PDF, Content-Type application/pdf)
// Adjunta o reemplaza el acta de entrega firmada del movimiento (RF21)
router.put("/:id/movimientos/:mov/acta", puedeRegistrar, express.raw({ type: "application/pdf", limit: MAX_ACTA }), async (req, res) => {
  const m = await movimientoVisible(req);
  if (!m) return res.status(404).json({ error: "Movimiento no encontrado" });
  const pdf = Buffer.isBuffer(req.body) ? req.body : null;
  if (!pdf?.length) return res.status(400).json({ error: "Adjunte el acta en PDF" });
  if (pdf.subarray(0, 5).toString("latin1") !== "%PDF-") return res.status(400).json({ error: "El archivo no es un PDF" });
  const nombre = `movimiento-${m.mov.id}.pdf`;
  await mkdir(ACTAS, { recursive: true });
  await writeFile(path.join(ACTAS, nombre), pdf);
  await prisma.movimiento.update({ where: { id: m.mov.id }, data: { actaPdf: nombre } });
  res.json({ mensaje: "Acta adjuntada", actaPdf: nombre });
});

// GET /api/activos/:id/movimientos/:mov/acta  (descarga el acta)
router.get("/:id/movimientos/:mov/acta", async (req, res) => {
  const m = await movimientoVisible(req);
  if (!m?.mov.actaPdf) return res.status(404).json({ error: "El movimiento no tiene acta" });
  const pdf = await readFile(path.join(ACTAS, path.basename(m.mov.actaPdf))).catch(() => null);
  if (!pdf) return res.status(404).json({ error: "No se encontró el archivo del acta" });
  res.set("Content-Type", "application/pdf");
  res.set("Content-Disposition", `inline; filename="acta-${m.activo.serial}-${m.mov.id}.pdf"`);
  res.send(pdf);
});

// PATCH /api/activos/:id/placa  (el activo fijo se pone en el CEDI, después de la entrada)
router.patch("/:id/placa", puedeRegistrar, async (req, res) => {
  const id = Number(req.params.id);
  const activoFijo = texto(req.body.activoFijo);
  if (!activoFijo) return res.status(400).json({ error: "Indique el activo fijo" });

  const activo = await prisma.activo.findFirst({ where: { id, ...(await filtroRegional(req.usuario.sub)) } });
  if (!activo) return res.status(404).json({ error: "Activo no encontrado" });
  if (activo.activoFijo) return res.status(400).json({ error: `El activo ya tiene placa ${activo.activoFijo}` });

  try {
    await prisma.activo.update({ where: { id }, data: { activoFijo } });
    res.json({ mensaje: "Placa registrada" });
  } catch (e) {
    if (e.code === "P2002") return res.status(409).json({ error: await mensajeRepetido(e, { activoFijo }) });
    throw e;
  }
});

// GET /api/activos/:id  (detalle con historial)
router.get("/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    return res.status(400).json({ error: "Identificador no válido" });
  }
  const activo = await prisma.activo.findFirst({
    where: { id, ...(await filtroRegional(req.usuario.sub)) },
    include: {
      modelo: { include: { tipo: true } },
      tienda: { select: { codigoTienda: true, nombre: true, cliente: true } },
      sede: { select: { nombre: true, tipo: true } },
      regional: { select: { abreviacion: true, nombre: true } },
      movimientos: {
        orderBy: [{ fecha: "desc" }, { id: "desc" }],
        include: {
          tiendaOrigen: { select: { codigoTienda: true, nombre: true } },
          tiendaDestino: { select: { codigoTienda: true, nombre: true } },
          sedeOrigen: { select: { nombre: true } },
          sedeDestino: { select: { nombre: true } },
          usuario: { select: { nombre: true } },
        },
      },
    },
  });
  if (!activo) {
    return res.status(404).json({ error: "Activo no encontrado" });
  }
  res.json(activo);
});

export default router;