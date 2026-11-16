import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requiereSesion, requiereRol } from "../lib/auth.js";
import { filtroRegional } from "../lib/alcance.js";

// Consulta de tiendas: todas las tiendas del alcance de cada persona, abiertas y cerradas,
// con los datos que llegan de TiendasSAP y BCT, y la ficha de cada una. Solo consulta; las cargas están en el Maestro de tiendas.
const router = Router();
router.use(requiereSesion, requiereRol("gestor", "analista", "coordinador", "subgerencia", "colaboracion_ti"));

const dia = (d) => (d ? d.toISOString().slice(0, 10) : null);

// GET /api/consulta-tiendas
router.get("/", async (req, res) => {
  const f = await filtroRegional(req.usuario.sub);
  const tiendas = await prisma.tienda.findMany({
    where: f.regionalId ? { centro: { regionalId: f.regionalId } } : {},
    orderBy: { codigoTienda: "asc" },
    select: {
      id: true, codigoTienda: true, nombre: true, cliente: true, estado: true,
      direccion: true, departamento: true, municipio: true, barrio: true, latitud: true, longitud: true,
      fechaApertura: true, fechaCierre: true, puestosPos: true, gerenteVentas: true, jefeZona: true,
      centro: { select: { codigo: true, nombre: true, regional: { select: { abreviacion: true } } } },
    },
  });
  res.json(tiendas.map((t) => ({
    id: t.id,
    codigo: t.codigoTienda,
    nombre: t.nombre,
    cliente: t.cliente,
    estado: t.estado,
    regional: t.centro.regional.abreviacion,
    centro: `${t.centro.codigo} ${t.centro.nombre}`,
    direccion: t.direccion,
    departamento: t.departamento,
    municipio: t.municipio,
    barrio: t.barrio,
    latitud: t.latitud == null ? null : Number(t.latitud),
    longitud: t.longitud == null ? null : Number(t.longitud),
    apertura: dia(t.fechaApertura),
    cierre: dia(t.fechaCierre),
    puestos: t.puestosPos,
    gerente: t.gerenteVentas,
    jefeZona: t.jefeZona,
  })));
});

const MOVIMIENTO = {
  entrada: "Entrada", asignacion: "Activo asignado", traslado: "Traslado de activo",
  envio_reparacion: "Enviado a reparación", retorno_reparacion: "Regresó de reparación", retiro: "Activo retirado",
};

// GET /api/consulta-tiendas/:id  (ficha de una tienda: datos, activos e historial)
router.get("/:id", async (req, res) => {
  const id = Number(req.params.id);
  const f = await filtroRegional(req.usuario.sub);
  const t = await prisma.tienda.findFirst({
    where: { id, ...(f.regionalId ? { centro: { regionalId: f.regionalId } } : {}) },
    include: { centro: { select: { codigo: true, nombre: true, regional: { select: { abreviacion: true } } } } },
  });
  if (!t) return res.status(404).json({ error: "No encontramos esa tienda en tus regionales" });

  const [activos, cambios, movimientos, posEnFalla, ultimaSap, ultimaBct] = await Promise.all([
    prisma.activo.findMany({
      where: { tiendaId: id, estado: { not: "retirado" } },
      select: { id: true, serial: true, estado: true, finGarantia: true, modelo: { select: { modelo: true, tipo: { select: { nombre: true } } } } },
      orderBy: { serial: "asc" },
    }),
    prisma.cambioTienda.findMany({
      where: { tiendaId: id }, orderBy: { fecha: "desc" }, take: 30,
      select: { fecha: true, campo: true, anterior: true, nuevo: true, carga: { select: { tipo: true } }, autor: { select: { nombre: true } } },
    }),
    prisma.movimiento.findMany({
      where: { OR: [{ tiendaOrigenId: id }, { tiendaDestinoId: id }] }, orderBy: { fecha: "desc" }, take: 30,
      select: { fecha: true, tipo: true, ticket: true, tiendaDestinoId: true, activo: { select: { serial: true } } },
    }),
    prisma.novedadPos.count({ where: { tiendaId: id, abierta: true } }),
    prisma.cargaMaestro.findFirst({ where: { tipo: "sap" }, orderBy: { cargadaEn: "desc" }, select: { cargadaEn: true } }),
    prisma.cargaMaestro.findFirst({ where: { tipo: "bct" }, orderBy: { cargadaEn: "desc" }, select: { cargadaEn: true } }),
  ]);

  // Activos por tipo: { Computador: 2, POS: 3 }
  const porTipo = {};
  for (const a of activos) porTipo[a.modelo.tipo.nombre] = (porTipo[a.modelo.tipo.nombre] ?? 0) + 1;

  // Historial: cambios de la tienda y movimientos de sus activos, del más reciente al más antiguo
  const origenCambio = (c) => (c.carga ? (c.carga.tipo === "sap" ? "TiendasSAP" : "BCT") : c.autor ? `Confirmó ${c.autor.nombre}` : "ITOM");
  const historial = [
    ...cambios.map((c) => ({ fecha: c.fecha, que: c.campo.charAt(0).toUpperCase() + c.campo.slice(1), antes: c.anterior, despues: c.nuevo, origen: origenCambio(c) })),
    ...movimientos.map((m) => ({
      fecha: m.fecha,
      que: MOVIMIENTO[m.tipo] ?? m.tipo,
      antes: m.tiendaDestinoId === id ? null : m.activo.serial,
      despues: m.tiendaDestinoId === id ? m.activo.serial : "Salió de la tienda",
      origen: m.ticket ? `Movimiento ${m.ticket}` : "Movimiento",
    })),
  ].sort((a, b) => b.fecha - a.fecha).slice(0, 30);

  res.json({
    id: t.id,
    codigo: t.codigoTienda,
    nombre: t.nombre,
    estado: t.estado,
    cliente: t.cliente,
    regional: t.centro.regional.abreviacion,
    centro: `${t.centro.codigo} ${t.centro.nombre}`,
    direccion: t.direccion,
    municipio: t.municipio,
    barrio: t.barrio,
    departamento: t.departamento,
    latitud: t.latitud == null ? null : Number(t.latitud),
    longitud: t.longitud == null ? null : Number(t.longitud),
    gerente: t.gerenteVentas,
    jefeZona: t.jefeZona,
    puestos: t.puestosPos,
    apertura: dia(t.fechaApertura),
    cierre: dia(t.fechaCierre),
    ultimaSap: ultimaSap?.cargadaEn ?? null,
    ultimaBct: ultimaBct?.cargadaEn ?? null,
    posEnFalla,
    porTipo,
    activos: activos.map((a) => ({ id: a.id, serial: a.serial, tipo: a.modelo.tipo.nombre, modelo: a.modelo.modelo, estado: a.estado, garantia: dia(a.finGarantia) })),
    historial,
  });
});

export default router;