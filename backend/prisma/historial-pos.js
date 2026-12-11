// Historial FICTICIO de cortes de monitoreo de POS (trabajo de grado), para ver las gráficas
// de mañanas y tardes de los últimos meses en el informe diario.
// Uso (en backend):  npm run historial-pos            crea el historial
//                    npm run historial-pos -- --borrar  lo quita
// Crea dos cortes por día (9:00 a. m. y 4:00 p. m., hora de Colombia) desde el 1 de marzo de 2026
// hasta el día anterior al primer corte que ya tenga la base (o hasta ayer), con POS en falla inventadas
// sobre las tiendas activas que tienen puestos POS. No toca los cortes que ya existen.
// Con --hasta-hoy (lo usa npm run datos-ficticios) llega hasta el último corte de hoy, salta las horas en que
// ya hay un corte cargado y deja abiertas las POS que siguen en falla, para ver POS Defective y Offline con datos.
import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const ARCHIVO = "historial-ficticio.xlsx";
const DESDE = "2026-03-01";
const DIA = 86400000;

// Números "aleatorios" repetibles
let semilla = 7;
const azar = () => ((semilla = (semilla * 1103515245 + 12345) % 2147483648) / 2147483648);
const entero = (min, max) => min + Math.floor(azar() * (max - min + 1));
// Cantidad al azar alrededor de un promedio (Poisson)
function poisson(media) {
  const l = Math.exp(-media);
  let k = 0, p = 1;
  do { k++; p *= azar(); } while (p > l);
  return k - 1;
}
const CAUSAS = ["POS NO RESPONDE", "FALLA IMPRESORA", "POS APAGADA", "CABLE DE RED", "FALLA DE DISCO", "SIN CONEXION", "FALLA ESCANER"];
// Hora de Colombia (UTC-5) como fecha
const hora = (dia, h) => new Date(`${dia}T${String(h).padStart(2, "0")}:00:00-05:00`);
const diaTexto = (d) => d.toISOString().slice(0, 10);

async function borrar() {
  const cortes = await prisma.cortePos.findMany({ where: { archivo: ARCHIVO }, select: { id: true } });
  const ids = cortes.map((c) => c.id);
  await prisma.detalleCorte.deleteMany({ where: { corteId: { in: ids } } });
  await prisma.novedadPos.deleteMany({ where: { primerCorteId: { in: ids } } });
  await prisma.cortePos.deleteMany({ where: { id: { in: ids } } });
  console.log(`Historial ficticio borrado: ${ids.length} cortes`);
}

async function main() {
  await borrar();
  if (process.argv.includes("--borrar")) return;

  const usuario = await prisma.usuario.findFirst({ where: { rol: "gestor" }, orderBy: { id: "asc" } })
    ?? await prisma.usuario.findFirst({ where: { esAdmin: true }, orderBy: { id: "asc" } });
  if (!usuario) throw new Error("Primero cree un usuario gestor o administrador");
  const tiendas = await prisma.tienda.findMany({ where: { estado: { in: ["AC", "CT"] }, puestosPos: { gt: 0 } }, select: { id: true, puestosPos: true } });
  if (!tiendas.length) throw new Error("No hay tiendas activas con puestos POS");
  const puestos = tiendas.reduce((s, t) => s + t.puestosPos, 0);

  // Hasta el día anterior al primer corte que ya existe (o hasta ayer)
  const primero = await prisma.cortePos.findFirst({ orderBy: { fechaHora: "asc" }, select: { fechaHora: true } });
  const ayer = new Date(Date.now() - 5 * 3600000 - DIA);
  const tope = primero ? new Date(Math.min(primero.fechaHora.getTime() - 5 * 3600000 - DIA, ayer.getTime())) : ayer;
  const hastaHoy = process.argv.includes("--hasta-hoy");
  // Horas que ya tienen un corte cargado (no se duplican)
  const ocupadas = new Set((await prisma.cortePos.findMany({ select: { fechaHora: true } })).map((c) => Math.floor(c.fechaHora.getTime() / 3600000)));
  const hasta = hastaHoy ? diaTexto(new Date(Date.now() - 5 * 3600000)) : diaTexto(tope);
  if (!hastaHoy && hasta < DESDE) return console.log("Ya hay cortes desde antes de marzo: no se crea historial");

  // Simulación: cada corte se recuperan algunas POS y aparecen otras. El promedio de POS en falla
  // ronda el 2 a 4 % de los puestos y cambia un poco de un mes a otro.
  const abiertas = new Map(); // "tienda-pos" -> novedad
  let cortes = 0, novedades = 0;
  for (let d = new Date(`${DESDE}T00:00:00Z`); diaTexto(d) <= hasta; d = new Date(d.getTime() + DIA)) {
    const dia = diaTexto(d);
    const mes = d.getUTCMonth();
    const objetivo = puestos * (0.024 + 0.012 * Math.sin((mes - 2) / 1.7) + 0.006 * azar());
    for (const [h, recupera, nuevas] of [[9, 0.25, 0.7], [16, 0.4, 0.3]]) {
      if (hora(dia, h) > new Date()) continue; // hoy: solo los cortes que ya pasaron
      if (ocupadas.has(Math.floor(hora(dia, h).getTime() / 3600000))) continue;
      const corte = await prisma.cortePos.create({ data: { fechaHora: hora(dia, h), archivo: ARCHIVO, usuarioId: usuario.id } });
      cortes++;
      const detalles = [];
      // Las que se recuperan en este corte
      for (const [k, n] of abiertas) {
        if (azar() < recupera) {
          abiertas.delete(k);
          await prisma.novedadPos.update({ where: { id: n.id }, data: { abierta: false, recuperadaCorteId: corte.id } });
          detalles.push({ corteId: corte.id, novedadId: n.id, clasificacion: "recuperado" });
        } else {
          detalles.push({ corteId: corte.id, novedadId: n.id, clasificacion: "persistente" });
        }
      }
      // Las nuevas
      const cuantas = poisson(objetivo * 0.55 * nuevas);
      for (let i = 0; i < cuantas; i++) {
        const t = tiendas[entero(0, tiendas.length - 1)];
        const pos = entero(1, t.puestosPos);
        const k = `${t.id}-${pos}`;
        if (abiertas.has(k)) continue;
        const n = await prisma.novedadPos.create({
          data: {
            tiendaId: t.id, pos, estadoMonitoreo: azar() < 0.75 ? "Defective" : "Offline", primerCorteId: corte.id, ultimoCorteId: corte.id,
            causa: CAUSAS[entero(0, CAUSAS.length - 1)], ticket: azar() < 0.8 ? `IM-${entero(10000, 99999)}` : null,
          },
        });
        novedades++;
        abiertas.set(k, n);
        detalles.push({ corteId: corte.id, novedadId: n.id, clasificacion: "nuevo" });
      }
      await prisma.detalleCorte.createMany({ data: detalles });
      const vigentes = [...abiertas.values()].map((n) => n.id);
      if (vigentes.length) await prisma.novedadPos.updateMany({ where: { id: { in: vigentes } }, data: { ultimoCorteId: corte.id } });
    }
  }
  // Al terminar el historial, las que siguen abiertas se dan por recuperadas para no mezclarse con los cortes reales
  if (abiertas.size && !hastaHoy) {
    const ultimo = await prisma.cortePos.findFirst({ where: { archivo: ARCHIVO }, orderBy: { fechaHora: "desc" } });
    for (const n of abiertas.values()) await prisma.novedadPos.update({ where: { id: n.id }, data: { abierta: false, recuperadaCorteId: ultimo.id } });
  }
  console.log(`Historial ficticio: ${cortes} cortes del ${DESDE} al ${hasta}, ${novedades} POS en falla sobre ${puestos} puestos`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
