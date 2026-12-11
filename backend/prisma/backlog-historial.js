// Historial ficticio del backlog de la mesa de ayuda: un reporte por día desde el 1 de agosto de 2026
// (inicio del desarrollo de ITOM) hasta hoy, como los que descarga el gestor de la mesa de ayuda.
// Cada reporte trae, como el de la mesa de ayuda, los casos registrados en su mes más los que siguen abiertos,
// con el estado que tenían ese día. 4 coordinadores, 40 asistentes de cuatro proveedores (propios, dos
// tercerizados y WMS) y unos 1.700 casos al mes.
// Uso (en backend): node prisma/backlog-historial.js   (lo ejecuta npm run datos-ficticios)
// Todo es inventado (RNF05). Si se ejecuta otra vez, primero borra los reportes ficticios anteriores.
import "dotenv/config";
import { prisma } from "../src/lib/prisma.js";

const DESDE = "2026-08-01";
const DIA = 86400000;
const H = 3600000;
const PREFIJOS = ["casos-ficticios-", "reporte-casos-prueba"];

let semilla = 20260801;
const azar = () => ((semilla = (semilla * 1103515245 + 12345) % 2147483648) / 2147483648);
const entre = (a, b) => a + Math.floor(azar() * (b - a + 1));
const ponderado = (pares) => {
  const t = pares.reduce((s, p) => s + p[1], 0);
  let r = azar() * t;
  for (const [v, w] of pares) if ((r -= w) < 0) return v;
  return pares[0][0];
};

// Equipo ficticio: 4 coordinadores; cada asistente con su proveedor y su ritmo de trabajo
const PROVEEDORES = [["D1", 24], ["XDC", 10], ["ISIT", 3], ["WMS", 3]];
const ASISTENTES = Array.from({ length: 40 }, (_, i) => {
  const proveedor = i < 24 ? "D1" : i < 34 ? "XDC" : i < 37 ? "ISIT" : "WMS";
  return {
    nombre: `Asistente ${String(i + 1).padStart(2, "0")}`,
    coordinador: proveedor === "WMS" ? "WMS" : `Coordinador ${"ABCD"[i % 4]}`, // los de WMS van aparte, como en el libro de casos
    proveedor,
    carga: proveedor === "WMS" ? 2.2 : 0.6 + azar() * 1.2, // cuántos casos recibe frente a los demás
    eficacia: proveedor === "WMS" ? 0.97 : 0.55 + azar() * 0.4, // probabilidad de resolver en días
  };
});
const SERVICIOS = [["Equipos de TI", 43], ["Dispositivos POS", 31], ["POS", 17], ["Infraestructura", 3], ["WIFI", 3], ["Activos de TI", 1], ["Gestión de usuarios", 1], ["Telefonía móvil", 1]];
const ABIERTOS = [["En Proceso", 45], ["Registrado", 25], ["Suspendido", 15], ["Devuelto", 8], ["Reabierto", 7]];

async function borrar() {
  const viejos = await prisma.corteBacklog.findMany({ where: { OR: PREFIJOS.map((p) => ({ archivo: { startsWith: p } })) }, select: { id: true } });
  await prisma.casoBacklog.deleteMany({ where: { corteId: { in: viejos.map((c) => c.id) } } });
  await prisma.corteBacklog.deleteMany({ where: { id: { in: viejos.map((c) => c.id) } } });
  return viejos.length;
}

// Historia de un caso: cuándo entra, si pasa por repuesto, cuándo se soluciona y se cierra
function historia(n, registro) {
  const a = ponderado(ASISTENTES.map((x) => [x, x.carga]));
  const tipo = azar() < 0.69 ? "Incidente" : "Requerimiento";
  const cancelado = azar() < 0.03 && a.proveedor !== "WMS" ? registro + entre(1, 48) * H : null;
  const wms = a.proveedor === "WMS"; // WMS resuelve en el día y no deja backlog
  const repuesto = !cancelado && !wms && azar() < 0.12;
  let solucion = null;
  if (!cancelado) {
    const rapido = wms || azar() < a.eficacia;
    const horas = repuesto ? entre(5, 40) * 24 : rapido ? Math.max(0.2, -Math.log(1 - azar()) * 10) : entre(2, 45) * 24 * (0.5 + azar());
    solucion = !wms && azar() < 0.06 ? null : registro + (wms ? Math.min(horas, 8) : horas) * H; // unos pocos se quedan sin atender
  }
  const intermedio = ponderado(ABIERTOS);
  return {
    numero: `${tipo === "Incidente" ? "IN" : "RF"}-${500000 + n}`, tipo, a, servicio: ponderado(SERVICIOS),
    registro, cancelado, repuesto, solucion, intermedio,
    repuestoDesde: repuesto ? registro + entre(4, 48) * H : null,
    cierre: solucion ? solucion + entre(24, 96) * H : null, // la mesa de ayuda lo cierra unos días después de solucionado
    sla: solucion ? solucion - registro <= (tipo === "Incidente" ? 48 : 72) * H : null,
  };
}

// Estado del caso en un instante (fin del día del reporte)
function estadoEn(h, t) {
  if (h.cancelado && h.cancelado <= t) return "Cancelado";
  if (h.solucion && h.solucion <= t) return h.cierre <= t ? "Cerrado" : "Solucionado";
  if (h.repuestoDesde && h.repuestoDesde <= t) return "Pendiente por Repuesto";
  return t - h.registro < 6 * H ? "Registrado" : h.intermedio;
}

async function main() {
  const borrados = await borrar();
  const admin = await prisma.usuario.findFirst({ where: { esAdmin: true }, orderBy: { id: "asc" } });
  const gestora = (await prisma.usuario.findFirst({ where: { rol: "gestor", activo: true }, orderBy: { id: "asc" } })) ?? admin;
  const hoy = new Date(new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" }) + "T00:00:00Z");
  const inicio = new Date(`${DESDE}T00:00:00Z`).getTime();

  // Casos: unos 70 por día hábil y 25 los fines de semana, registrados entre las 6 a. m. y las 9 p. m.
  const casos = [];
  for (let d = inicio; d <= hoy.getTime(); d += DIA) {
    const finde = [0, 6].includes(new Date(d).getUTCDay());
    const n = finde ? entre(18, 32) : entre(55, 85);
    for (let k = 0; k < n; k++) casos.push(historia(casos.length + 1, d + entre(6 * 60, 21 * 60) * 60000));
  }
  casos.sort((x, y) => x.registro - y.registro);

  let filas = 0;
  let reportes = 0;
  for (let d = inicio; d <= hoy.getTime(); d += DIA) {
    const fin = d + DIA; // el reporte se descarga al final del día
    const mes = new Date(d).toISOString().slice(0, 7);
    const visibles = casos.filter((h) => {
      if (h.registro >= fin) return false;
      if (new Date(h.registro).toISOString().slice(0, 7) === mes) return true;
      const e = estadoEn(h, fin);
      return e !== "Cancelado" && e !== "Solucionado" && e !== "Cerrado"; // de meses anteriores, solo los que siguen abiertos
    });
    const fecha = new Date(d);
    if (await prisma.corteBacklog.findUnique({ where: { fecha } })) continue; // un reporte real de ese día se respeta
    const corte = await prisma.corteBacklog.create({ data: { fecha, archivo: `casos-ficticios-${fecha.toISOString().slice(0, 10)}.xlsx`, usuarioId: gestora.id } });
    const datos = visibles.map((h) => {
      const estado = estadoEn(h, fin);
      const cerrado = estado === "Solucionado" || estado === "Cerrado";
      return {
        corteId: corte.id, numero: h.numero, tipo: h.tipo, estado, especialista: h.a.nombre, coordinador: h.a.coordinador,
        proveedor: h.a.proveedor, servicio: h.servicio, fechaRegistro: new Date(h.registro),
        fechaSolucion: cerrado ? new Date(h.solucion) : null, cumpleSla: cerrado ? h.sla : null,
      };
    });
    for (let i = 0; i < datos.length; i += 5000) await prisma.casoBacklog.createMany({ data: datos.slice(i, i + 5000) });
    filas += datos.length;
    reportes++;
  }
  console.log(`Backlog ficticio: ${borrados} reportes anteriores borrados; ${reportes} reportes diarios desde ${DESDE} con ${casos.length} casos (${filas} filas).`);
}

await main();
await prisma.$disconnect();
