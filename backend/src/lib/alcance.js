import { prisma } from "./prisma.js";

// Regionales que el usuario puede ver: null significa todas.
// Se consulta en cada petición: si el administrador le cambia las regionales, aplica de inmediato.
export async function regionalesPermitidas(usuarioId) {
  const u = await prisma.usuario.findUnique({
    where: { id: usuarioId },
      select: {
      activo: true, suspendidoHasta: true, nacional: true, rol: true,
      regionales: { select: { regionalId: true } },
    },
  });
  if (!u || !u.activo || (u.suspendidoHasta && u.suspendidoHasta > new Date())) return [];
  // Nacional y subgerencia ven todas las regionales
  if (u.nacional || u.rol === "subgerencia") return null;
  return u.regionales.map((r) => r.regionalId);
}

// Filtro de Prisma con las regionales que el usuario puede ver
export async function filtroRegional(usuarioId) {
  const ids = await regionalesPermitidas(usuarioId);
  return ids === null ? {} : { regionalId: { in: ids } };
}

// ¿Puede el usuario trabajar con esta regional?
export async function puedeUsarRegional(usuarioId, regionalId) {
  const ids = await regionalesPermitidas(usuarioId);
  return ids === null || ids.includes(regionalId);
}

// Texto corto para mostrar en pantalla qué ve el usuario
export function describirAlcance(u) {
  if (u.rol === "subgerencia") return u.zona ? `Nacional · ${u.zona.nombre} a cargo` : "Nacional";
  if (u.nacional) return "Nacional";
  const abreviaciones = u.regionales.map((r) => r.regional.abreviacion).sort();
  return abreviaciones.length ? abreviaciones.join(", ") : "Sin regional asignada";
}