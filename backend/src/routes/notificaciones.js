import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requiereSesion } from "../lib/auth.js";

const router = Router();
router.use(requiereSesion);

// GET /api/notificaciones  (las 30 más recientes y cuántas faltan por leer)
router.get("/", async (req, res) => {
  const where = { usuarioId: req.usuario.sub };
  const [lista, sinLeer] = await Promise.all([
    prisma.notificacion.findMany({ where, orderBy: { creadaEn: "desc" }, take: 30 }),
    prisma.notificacion.count({ where: { ...where, leida: false } }),
  ]);
  res.json({ sinLeer, lista });
});

// POST /api/notificaciones/leidas  (marca como leídas: una si llega "id", si no, todas)
router.post("/leidas", async (req, res) => {
  const id = Number(req.body.id);
  await prisma.notificacion.updateMany({
    where: { usuarioId: req.usuario.sub, leida: false, ...(id && { id }) },
    data: { leida: true },
  });
  res.json({ mensaje: "Listo" });
});

export default router;