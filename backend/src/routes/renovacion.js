import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requiereSesion, requiereRol } from "../lib/auth.js";
import { regionalesPermitidas } from "../lib/alcance.js";

// CU06 Consultar candidatos a renovación por obsolescencia (RF12, RN06).
// Lee la vista v_candidatos_renovacion: equipos no retirados fuera de garantía.
// Tiempo de obsolescencia = meses desde el fin de la garantía. Semáforo de prioridad:
// alta (rojo) 24 meses o más, media (amarillo) de 12 a 23, baja (verde) menos de 12.
export const PRIORIDAD = { alta: 24, media: 12 };
export function mesesDesde(fecha, hoy = new Date()) {
  const f = new Date(fecha);
  let m = (hoy.getUTCFullYear() - f.getUTCFullYear()) * 12 + (hoy.getUTCMonth() - f.getUTCMonth());
  if (hoy.getUTCDate() < f.getUTCDate()) m -= 1;
  return Math.max(m, 0);
}
const prioridadDe = (meses) => (meses >= PRIORIDAD.alta ? "alta" : meses >= PRIORIDAD.media ? "media" : "baja");
const router = Router();
router.use(requiereSesion, requiereRol("gestor", "subgerencia", "coordinador", "analista"));

// GET /api/renovacion?regional=ATN
router.get("/", async (req, res) => {
  const permitidas = await regionalesPermitidas(req.usuario.sub);
  const regional = req.query.regional ? String(req.query.regional).toUpperCase().slice(0, 5) : null;

  const filas = await prisma.$queryRaw`
    SELECT v.*, a.regional_id
      FROM v_candidatos_renovacion v JOIN activo a ON a.id = v.id
     ORDER BY v.fin_garantia, v.serial`;
  const lista = filas
    .filter((f) => permitidas === null || permitidas.includes(f.regional_id))
    .filter((f) => !regional || f.regional === regional)
    .map((f) => ({
      id: f.id,
      serial: f.serial,
      activoFijo: f.activo_fijo,
      estado: f.estado,
      tipo: f.tipo_equipo,
      fabricante: f.fabricante,
      modelo: f.modelo,
      regional: f.regional,
      tienda: f.codigo_tienda,
      responsable: f.responsable,
      fechaCompra: f.fecha_compra,
      finGarantia: f.fin_garantia,
      mesesObsolescencia: mesesDesde(f.fin_garantia),
    }))
    .map((f) => ({ ...f, prioridad: prioridadDe(f.mesesObsolescencia) }))
    .sort((a, b) => b.mesesObsolescencia - a.mesesObsolescencia || a.serial.localeCompare(b.serial));
  // Solicitud de renovación que ya renueva el equipo
  const abiertas = await prisma.solicitud.findMany({
    where: { activoActualId: { in: lista.map((f) => f.id) }, estado: { notIn: ["cerrada", "anulada"] } },
    select: { id: true, ticket: true, activoActualId: true },
  });
  const porActivo = new Map(abiertas.map((s) => [s.activoActualId, s]));
  for (const f of lista) {
    f.solicitud = porActivo.get(f.id)?.ticket ?? null;
    f.solicitudId = porActivo.get(f.id)?.id ?? null;
  }
  const cuenta = (p) => lista.filter((f) => f.prioridad === p).length;
  res.json({
    resumen: { total: lista.length, conSolicitud: abiertas.length, alta: cuenta("alta"), media: cuenta("media"), baja: cuenta("baja") },
    candidatos: lista,
  });
});

export default router;
