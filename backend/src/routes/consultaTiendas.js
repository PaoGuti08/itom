import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requiereSesion, requiereRol } from "../lib/auth.js";
import { filtroRegional } from "../lib/alcance.js";

// Consulta de tiendas: todas las tiendas del alcance de cada persona, abiertas y cerradas,
// con los datos que llegan de TiendasSAP y BCT. Solo consulta; las cargas están en el Maestro de tiendas.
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

export default router;