import { prisma } from "./prisma.js";

// Filtro de Prisma con las regionales que el usuario puede ver.
// Se consulta en cada petición: si el administrador le cambia las regionales, aplica de inmediato.
export async function filtroRegional(usuarioId) {
  const u = await prisma.usuario.findUnique({
    where: { id: usuarioId },
    select: { activo: true, nacional: true, rol: true, regionales: { select: { regionalId: true } } },
  });
  if (!u || !u.activo) return { regionalId: { in: [] } };
  // Nacional y subgerencia ven todas las regionales
  if (u.nacional || u.rol === "subgerencia") return {};
  return { regionalId: { in: u.regionales.map((r) => r.regionalId) } };
}

// Texto corto para mostrar en pantalla qué ve el usuario
export function describirAlcance(u) {
  if (u.rol === "subgerencia") return u.zona ? `Nacional · ${u.zona.nombre} a cargo` : "Nacional";
  if (u.nacional) return "Nacional";
  const abreviaciones = u.regionales.map((r) => r.regional.abreviacion).sort();
  return abreviaciones.length ? abreviaciones.join(", ") : "Sin regional asignada";
}