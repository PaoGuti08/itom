import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requiereSesion, requiereRol } from "../lib/auth.js";

const router = Router();
router.use(requiereSesion, requiereRol("gestor", "analista", "coordinador", "subgerencia", "colaboracion_ti"));

// Usuarios de Nacional (sin regional) ven todo; los demás, solo su regional
const alcance = (usuario) => (usuario.regionalId ? { regionalId: usuario.regionalId } : {});

const resumen = {
  id: true, serial: true, imei: true, activoFijo: true, estado: true, tipoUbicacion: true, responsable: true,
  modelo: { select: { modelo: true, descripcion: true, tipo: { select: { nombre: true } } } },
  tienda: { select: { codigoTienda: true, nombre: true } },
  sede: { select: { nombre: true } },
  regional: { select: { abreviacion: true } },
};

// GET /api/activos/buscar?q=texto
router.get("/buscar", async (req, res) => {
  const q = String(req.query.q || "").trim();
  if (q.length < 3) {
    return res.status(400).json({ error: "Escriba al menos 3 caracteres" });
  }
  const contiene = { contains: q, mode: "insensitive" };
  const activos = await prisma.activo.findMany({
    where: {
      ...alcance(req.usuario),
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

// GET /api/activos/:id  (detalle con historial)
router.get("/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    return res.status(400).json({ error: "Identificador no válido" });
  }
  const activo = await prisma.activo.findFirst({
    where: { id, ...alcance(req.usuario) },
    include: {
      modelo: { include: { tipo: true } },
      tienda: { select: { codigoTienda: true, nombre: true, cliente: true } },
      sede: { select: { nombre: true, tipo: true } },
      regional: { select: { abreviacion: true, nombre: true } },
      movimientos: {
        orderBy: { fecha: "desc" },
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