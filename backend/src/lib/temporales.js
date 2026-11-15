import { prisma } from "./prisma.js";
import { tipoTemporal } from "./cargos.js";

// La fecha de fin es el último día del encargo o del contrato. A las 0 horas del día siguiente (hora Colombia):
// - Encargo (E): avisa en la campana a la subgerencia de su zona, a los gestores y al administrador, para aprobar o no el período de prueba.
// - Aprendiz: queda inactivo definitivamente (los aprendices no se renuevan) y se avisa también a su coordinador.
// Se revisa al arrancar el servidor y cada medianoche. Cada persona se avisa una sola vez.

const corto = (c) => c.replace(/\s*•\s*Sistemas$/, "");
const dia = (d) => d.toISOString().slice(0, 10).split("-").reverse().join("/");
// Hoy en Colombia, como fecha sin hora (así se guarda la fecha de fin)
const hoyColombia = () => new Date(`${new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" })}T00:00:00Z`);

export async function revisarTemporales() {
  const vencidos = await prisma.usuario.findMany({
    where: { finTemporal: { lt: hoyColombia() }, avisoTemporalEn: null, inactivoDefinitivoEn: null },
    select: {
      id: true, nombre: true, cargo: true, finTemporal: true, zonaId: true,
      regionales: { select: { regionalId: true, regional: { select: { zonaId: true } } } },
    },
  });
  if (!vencidos.length) return 0;

  const decisores = await prisma.usuario.findMany({
    where: { activo: true, inactivoDefinitivoEn: null, OR: [{ esAdmin: true }, { rol: { in: ["gestor", "subgerencia", "coordinador"] } }] },
    select: { id: true, rol: true, esAdmin: true, zonaId: true, regionales: { select: { regionalId: true } } },
  });

  for (const u of vencidos) {
    const tipo = tipoTemporal(u.cargo);
    if (!tipo) {
      // Ya no es un cargo temporal: no hay nada que avisar
      await prisma.usuario.update({ where: { id: u.id }, data: { avisoTemporalEn: new Date() } });
      continue;
    }
    const zonas = new Set(u.zonaId ? [u.zonaId] : u.regionales.map((r) => r.regional.zonaId).filter(Boolean));
    const suyas = u.regionales.map((r) => r.regionalId);
    const avisar = decisores.filter((d) => d.id !== u.id && (
      d.esAdmin
      || (tipo === "encargo" && d.rol === "gestor")
      || (d.rol === "subgerencia" && zonas.has(d.zonaId))
      || (tipo === "aprendiz" && d.rol === "coordinador" && suyas.length > 0
        && suyas.every((r) => d.regionales.some((x) => x.regionalId === r)))
    ));
    const [titulo, mensaje] = tipo === "encargo"
      ? ["Período de prueba terminado", `${u.nombre} terminó el período de prueba como ${corto(u.cargo)} el ${dia(u.finTemporal)}. Apruébalo o no en Mi equipo.`]
      : ["Terminó un contrato de aprendiz", `El contrato de ${u.nombre} terminó el ${dia(u.finTemporal)} y quedó inactivo definitivamente. Si la fecha estaba mal, reactívalo en Mi equipo y corrígela.`];

    const cambios = [
      prisma.notificacion.createMany({ data: avisar.map((d) => ({ usuarioId: d.id, titulo, mensaje, enlace: "/equipo" })) }),
    ];
    if (tipo === "aprendiz") {
      cambios.push(
        prisma.usuario.update({ where: { id: u.id }, data: { avisoTemporalEn: new Date(), activo: false, suspendidoHasta: null, inactivoDefinitivoEn: new Date() } }),
        // Lo hizo ITOM solo: en el historial queda como autor la misma persona
        prisma.historialUsuario.create({ data: { usuarioId: u.id, autorId: u.id, accion: "contrato terminado", detalle: `ITOM lo inactivó definitivamente: el contrato terminó el ${dia(u.finTemporal)}` } }),
      );
    } else {
      cambios.push(prisma.usuario.update({ where: { id: u.id }, data: { avisoTemporalEn: new Date() } }));
    }
    await prisma.$transaction(cambios);
  }
  return vencidos.length;
}

// Revisa ahora y luego cada día a las 0 horas de Colombia (UTC-5, sin horario de verano)
export function programarRevisionTemporales() {
  const revisar = () => revisarTemporales().catch((e) => console.error("No se pudieron revisar los cargos temporales:", e.message));
  const siguiente = () => {
    const ahora = Date.now();
    const medianoche = new Date(ahora - 5 * 3600 * 1000);
    medianoche.setUTCHours(24, 0, 5, 0); // 0:00:05 del día siguiente en Colombia
    setTimeout(() => { revisar(); siguiente(); }, medianoche.getTime() + 5 * 3600 * 1000 - ahora);
  };
  revisar();
  siguiente();
}