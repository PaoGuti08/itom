import { prisma } from "./prisma.js";
import { hoyColombia } from "./celulares.js";

// Jueves y viernes a las 8:00 a. m. (hora Colombia), ITOM recuerda en la campana a coordinadores,
// analistas y aprendices que el lunes se piden los celulares. La hora límite que se comunica es el viernes
// a las 4:00 p. m., pero ITOM recibe hasta el domingo a las 11:59 p. m.
const TITULO = "Recordatorio: solicitudes de celulares";

export async function enviarRecordatorioCelulares() {
  const hoy = hoyColombia();
  const dia = hoy.getUTCDay(); // 4 = jueves, 5 = viernes
  if (dia !== 4 && dia !== 5) return 0;
  // Una sola vez por día, aunque el servidor se reinicie
  const yaEnviado = await prisma.notificacion.findFirst({ where: { titulo: TITULO, creadaEn: { gte: new Date(hoy.getTime() + 5 * 3600000) } } });
  if (yaEnviado) return 0;

  const regionales = await prisma.usuario.findMany({
    where: { rol: { in: ["coordinador", "analista"] }, activo: true, inactivoDefinitivoEn: null },
    select: { id: true, _count: { select: { solicitudesCelular: { where: { estado: { in: ["borrador", "denegada"] } } } } } },
  });
  const cuando = dia === 4 ? "Mañana viernes" : "Hoy";
  await prisma.notificacion.createMany({
    data: regionales.map((u) => {
      const pendientes = u._count.solicitudesCelular;
      return {
        usuarioId: u.id,
        titulo: TITULO,
        mensaje: `${cuando} a las 4:00 p. m. es la hora límite para las solicitudes de celulares. `
          + (pendientes ? `Tienes ${pendientes} sin enviar: complétala${pendientes === 1 ? "" : "s"} con sus soportes.` : "Completa lo que haga falta con sus soportes."),
        enlace: "/celulares",
      };
    }),
  });
  return regionales.length;
}

export function programarRecordatoriosCelulares() {
  const revisar = () => {
    // Desde las 8:00 a. m. de Colombia (13:00 UTC)
    if (new Date().getUTCHours() < 13) return;
    enviarRecordatorioCelulares().catch((e) => console.error("No se pudo enviar el recordatorio de celulares:", e.message));
  };
  revisar();
  setInterval(revisar, 30 * 60 * 1000); // revisa cada media hora
}