import { prisma } from "./prisma.js";

// Convierte el destino que llega del formulario en los campos de ubicación del activo.
// El destino puede ser una tienda (tiendaId), una sede (sedeId) o rodamiento (con responsable).
// Devuelve { error } si algo no cuadra.
export async function resolverDestino(destino = {}, regionalRodamiento) {
  const { tiendaId, sedeId, rodamiento } = destino;
  const elegidos = [tiendaId, sedeId, rodamiento].filter(Boolean).length;
  if (elegidos !== 1) return { error: "Indique un solo destino: tienda, sede o rodamiento" };

  const responsable = texto(destino.responsable);
  const cargoResponsable = texto(destino.cargoResponsable);

  if (tiendaId) {
    const tienda = await prisma.tienda.findUnique({
      where: { id: Number(tiendaId) },
      include: { centro: { select: { regionalId: true } } },
    });
    if (!tienda) return { error: "La tienda no existe" };
    if (tienda.estado === "CE") return { error: "La tienda está cerrada definitivamente" };
    return {
      campos: { tipoUbicacion: "tienda", tiendaId: tienda.id, sedeId: null, responsable, cargoResponsable },
      regionalId: tienda.centro.regionalId,
    };
  }

  if (sedeId) {
    const sede = await prisma.sede.findUnique({ where: { id: Number(sedeId) } });
    if (!sede) return { error: "La sede no existe" };
    return {
      campos: { tipoUbicacion: "sede", tiendaId: null, sedeId: sede.id, responsable, cargoResponsable },
      regionalId: sede.regionalId,
    };
  }

  // Rodamiento: equipos que lleva una persona, como los jefes de zona
  if (!responsable) return { error: "Para rodamiento indique el responsable" };
  const regionalId = Number(destino.regionalId) || regionalRodamiento;
  if (!regionalId) return { error: "Para rodamiento indique la regional" };
  return {
    campos: { tipoUbicacion: "rodamiento", tiendaId: null, sedeId: null, responsable, cargoResponsable },
    regionalId,
  };
}

// Texto limpio o null si viene vacío
export function texto(valor) {
  const t = String(valor ?? "").trim();
  return t || null;
}

// Fecha "AAAA-MM-DD" o null. Devuelve undefined si el formato no es válido.
export function fechaCorta(valor) {
  if (!valor) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return undefined;
  const f = new Date(valor);
  return Number.isNaN(f.getTime()) ? undefined : f;
}

// Fecha de hoy en Colombia, guardada sin hora como las demás fechas
export function hoyColombia() {
  return new Date(new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" }));
}

// Fecha del movimiento: la que indique el usuario (no futura) o la de hoy.
// Devuelve undefined si no es válida.
export function fechaMovimiento(valor) {
  const hoy = hoyColombia();
  const f = fechaCorta(valor);
  if (f === undefined || f > hoy) return undefined;
  return f || hoy;
}