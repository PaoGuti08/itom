import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requiereSesion, requiereRol } from "../lib/auth.js";
import { regionalesPermitidas } from "../lib/alcance.js";

// CU06 Consultar candidatos a renovación (RF12, RN06).
// Lee la vista v_candidatos_renovacion: garantía o leasing vencidos, o más de 5 años desde la compra.
const router = Router();
router.use(requiereSesion, requiereRol("gestor", "subgerencia", "coordinador", "analista"));

const CRITERIOS = { garantia: "garantia_vencida", leasing: "leasing_vencido", antiguedad: "mayor_5_anios" };

// GET /api/renovacion?criterio=garantia|leasing|antiguedad&regional=ATN
router.get("/", async (req, res) => {
  const criterio = req.query.criterio ? CRITERIOS[req.query.criterio] : null;
  if (req.query.criterio && !criterio) return res.status(400).json({ error: "Criterio no válido: use garantia, leasing o antiguedad" });
  const permitidas = await regionalesPermitidas(req.usuario.sub);
  const regional = req.query.regional ? String(req.query.regional).toUpperCase().slice(0, 5) : null;

  const filas = await prisma.$queryRaw`
    SELECT v.*, a.regional_id
      FROM v_candidatos_renovacion v JOIN activo a ON a.id = v.id
     ORDER BY v.fin_garantia NULLS LAST, v.serial`;
  const lista = filas
    .filter((f) => permitidas === null || permitidas.includes(f.regional_id))
    .filter((f) => !regional || f.regional === regional)
    .filter((f) => !criterio || f[criterio])
    .map(({ regional_id, ...f }) => ({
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
      finLeasing: f.fin_leasing,
      garantiaVencida: f.garantia_vencida,
      leasingVencido: f.leasing_vencido,
      mayor5Anios: f.mayor_5_anios,
    }));
  // Solicitud de compra abierta que ya renueva el equipo (Compras, motivo renovación por obsolescencia)
  const abiertas = await prisma.solicitud.findMany({
    where: { activoActualId: { in: lista.map((f) => f.id) }, estado: { notIn: ["cerrada", "anulada"] } },
    select: { id: true, ticket: true, activoActualId: true },
  });
  const porActivo = new Map(abiertas.map((s) => [s.activoActualId, s]));
  for (const f of lista) {
    f.solicitud = porActivo.get(f.id)?.ticket ?? null;
    f.solicitudId = porActivo.get(f.id)?.id ?? null;
  }
  const cuenta = (campo) => lista.filter((f) => f[campo]).length;
  res.json({
    resumen: { total: lista.length, conSolicitud: abiertas.length, garantiaVencida: cuenta("garantiaVencida"), leasingVencido: cuenta("leasingVencido"), mayor5Anios: cuenta("mayor5Anios") },
    candidatos: lista,
  });
});

export default router;
