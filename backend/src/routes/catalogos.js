import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requiereSesion } from "../lib/auth.js";
import { regionalesPermitidas } from "../lib/alcance.js";

// Listas para llenar los formularios
const router = Router();
router.use(requiereSesion);

// GET /api/catalogos/modelos
router.get("/modelos", async (req, res) => {
  res.json(await prisma.modeloEquipo.findMany({
    select: { id: true, fabricante: true, modelo: true, descripcion: true, tipo: { select: { nombre: true } } },
    orderBy: [{ tipo: { nombre: "asc" } }, { modelo: "asc" }],
  }));
});

// GET /api/catalogos/tipos
router.get("/tipos", async (req, res) => {
  res.json(await prisma.tipoEquipo.findMany({ select: { id: true, nombre: true }, orderBy: { nombre: "asc" } }));
});

// GET /api/catalogos/regionales  (solo las que el usuario puede usar)
router.get("/regionales", async (req, res) => {
  const ids = await regionalesPermitidas(req.usuario.sub);
  res.json(await prisma.regional.findMany({
    where: ids === null ? {} : { id: { in: ids } },
    select: { id: true, abreviacion: true, nombre: true },
    orderBy: { abreviacion: "asc" },
  }));
});

// GET /api/catalogos/sedes  (todas: un activo se puede enviar a otra regional)
router.get("/sedes", async (req, res) => {
  res.json(await prisma.sede.findMany({
    select: { id: true, nombre: true, tipo: true, regionalId: true, regional: { select: { abreviacion: true } } },
    orderBy: [{ regional: { abreviacion: "asc" } }, { tipo: "asc" }, { nombre: "asc" }],
  }));
});

// GET /api/catalogos/tiendas?q=texto  (abiertas o cerradas temporalmente)
router.get("/tiendas", async (req, res) => {
  const q = String(req.query.q || "").trim();
  if (q.length < 3) return res.json([]);
  const contiene = { contains: q, mode: "insensitive" };
  res.json(await prisma.tienda.findMany({
    where: { estado: { not: "CE" }, OR: [{ codigoTienda: contiene }, { nombre: contiene }] },
    select: { id: true, codigoTienda: true, nombre: true, estado: true, centro: { select: { regional: { select: { abreviacion: true } } } } },
    orderBy: { codigoTienda: "asc" },
    take: 20,
  }));
});

export default router;