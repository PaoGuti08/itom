import { prisma } from "./prisma.js";

// Crea la misma notificación para varios usuarios (sin repetir)
export async function notificar(usuarioIds, { titulo, mensaje, enlace }) {
  const ids = [...new Set(usuarioIds)];
  if (!ids.length) return;
  await prisma.notificacion.createMany({
    data: ids.map((usuarioId) => ({ usuarioId, titulo, mensaje, enlace })),
  });
}

// Usuarios activos de una regional con alguno de estos roles
export async function usuariosDeRegional(regionalId, roles) {
  const filas = await prisma.usuarioRegional.findMany({
    where: { regionalId, usuario: { activo: true, rol: { in: roles } } },
    select: { usuarioId: true },
  });
  return filas.map((f) => f.usuarioId);
}

// Gestores de Operaciones de TI (Nacional)
export async function gestoresNacionales() {
  const filas = await prisma.usuario.findMany({
    where: { activo: true, rol: "gestor", nacional: true },
    select: { id: true },
  });
  return filas.map((f) => f.id);
}