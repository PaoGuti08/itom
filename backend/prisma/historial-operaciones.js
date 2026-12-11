// Historial ficticio de la operación desde el 1 de agosto de 2026 (inicio del desarrollo de ITOM) hasta hoy,
// para que todos los módulos y el Portal de Informes tengan datos en cada mes:
// - aperturas de tiendas con su canal de conectividad (la mayoría instalado antes de abrir),
// - casos de conectividad con el operador,
// - solicitudes de compra con su revisión, despacho, recepción en el CEDI y entrega,
// - renovación por obsolescencia,
// - traslados y reparaciones de los activos.
// Uso (en backend): node prisma/historial-operaciones.js   (lo ejecuta npm run datos-ficticios, después de datos-prueba)
// Todo es inventado (RNF05). Si se ejecuta otra vez, primero borra lo que creó antes.
import "dotenv/config";
import { prisma } from "../src/lib/prisma.js";
import { verificacionesCompra, soportesCompra, DIAGNOSTICOS_EQUIPO } from "../src/lib/compras.js";

const DESDE = "2026-08-01";
const DIA = 86400000;
const MARCA = "Dato de prueba (historial)";
const MARCA_DATOS = "Dato de prueba"; // activos de datos-prueba.js

let semilla = 20260802;
const azar = () => ((semilla = (semilla * 1103515245 + 12345) % 2147483648) / 2147483648);
const entre = (a, b) => a + Math.floor(azar() * (b - a + 1));
const uno = (l) => l[Math.floor(azar() * l.length)];
const digitos = (n) => Array.from({ length: n }, () => entre(0, 9)).join("");
const letras = (n) => Array.from({ length: n }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789"[entre(0, 33)]).join("");
const sumar = (d, dias) => new Date(d.getTime() + dias * DIA);
const soloDia = (d) => new Date(d.toISOString().slice(0, 10) + "T00:00:00Z");

async function borrar() {
  const tiendas = (await prisma.tienda.findMany({ where: { cliente: { startsWith: "995" } }, select: { id: true } })).map((t) => t.id);
  const activos = (await prisma.activo.findMany({ where: { observaciones: MARCA }, select: { id: true } })).map((a) => a.id);
  const solicitudes = (await prisma.solicitud.findMany({ where: { OR: [{ observaciones: MARCA }, { tiendaId: { in: tiendas } }] }, select: { id: true } })).map((s) => s.id);
  await prisma.entregaSolicitud.deleteMany({ where: { OR: [{ solicitudId: { in: solicitudes } }, { activoId: { in: activos } }] } });
  await prisma.solicitud.deleteMany({ where: { id: { in: solicitudes } } });
  await prisma.despachoItem.deleteMany({ where: { OR: [{ activoId: { in: activos } }, { despacho: { guia: { startsWith: "GHIS" } } }] } });
  await prisma.despacho.deleteMany({ where: { guia: { startsWith: "GHIS" } } });
  await prisma.movimiento.deleteMany({ where: { OR: [{ observaciones: MARCA }, { activoId: { in: activos } }, { tiendaOrigenId: { in: tiendas } }, { tiendaDestinoId: { in: tiendas } }] } });
  await prisma.activo.deleteMany({ where: { id: { in: activos } } });
  await prisma.caso.deleteMany({ where: { OR: [{ ticket: { startsWith: "CAS-H" } }, { tiendaId: { in: tiendas } }] } });
  await prisma.servicioConectividad.deleteMany({ where: { tiendaId: { in: tiendas } } });
  await prisma.cambioTienda.deleteMany({ where: { tiendaId: { in: tiendas } } });
  await prisma.tienda.deleteMany({ where: { id: { in: tiendas } } });
}

async function main() {
  await borrar();
  const admin = await prisma.usuario.findFirst({ where: { esAdmin: true }, orderBy: { id: "asc" } });
  if (!admin) throw new Error("Primero cree el usuario administrador");
  const gestora = (await prisma.usuario.findFirst({ where: { rol: "gestor", activo: true }, orderBy: { id: "asc" } })) ?? admin;
  const regionales = await prisma.regional.findMany({
    orderBy: { codigo: "asc" },
    include: { centros: { orderBy: { codigo: "asc" }, take: 1 }, sedes: { where: { tipo: "cedi" } } },
  });
  const operadores = await prisma.operador.findMany({ orderBy: { id: "asc" } });
  const tiendas = await prisma.tienda.findMany({ where: { cliente: { startsWith: "99" }, estado: "AC" }, include: { servicios: { where: { tipoEnlace: "principal" } }, centro: true } });
  const activos = await prisma.activo.findMany({ where: { observaciones: MARCA_DATOS }, include: { modelo: true } });
  if (!tiendas.length || !activos.length) throw new Error("Primero ejecute node prisma/datos-prueba.js");
  const tipos = Object.fromEntries((await prisma.tipoEquipo.findMany()).map((t) => [t.nombre, t.id]));
  const modelos = await prisma.modeloEquipo.findMany({ where: { tipoId: { in: Object.values(tipos) } } });
  const cargos = (await prisma.cargoEmpresa.findMany({ select: { nombre: true } })).map((c) => c.nombre);
  const usados = new Set((await prisma.activo.findMany({ select: { serial: true } })).map((a) => a.serial));
  const serial = () => { let s; do s = "HS" + letras(8); while (usados.has(s)); usados.add(s); return s; };

  const hoy = soloDia(new Date(Date.now() - 5 * 3600000)); // hoy en Colombia
  const meses = [];
  for (let m = new Date(`${DESDE}T00:00:00Z`); m <= hoy; m = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 1))) {
    const fin = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 1));
    meses.push({ inicio: m, fin: fin > hoy ? sumar(hoy, 1) : fin, dias: Math.round(((fin > hoy ? sumar(hoy, 1) : fin) - m) / DIA) });
  }
  const enMes = (mes, desdeFin = 0) => new Date(mes.inicio.getTime() + Math.floor(azar() * Math.max(1, mes.dias - desdeFin)) * DIA);
  const cuenta = { aperturas: 0, casos: 0, solicitudes: 0, renovaciones: 0, recibidos: 0, entregados: 0, movimientos: 0, despachos: 0 };

  // 1. Aperturas: de 3 a 5 tiendas por mes; casi todas abren con el canal ya instalado
  let n = 0;
  for (const mes of meses) {
    const total = Math.max(1, Math.round(entre(3, 5) * (mes.dias / 30)));
    for (let k = 0; k < total; k++) {
      n++;
      const r = regionales[n % regionales.length];
      const centro = r.centros[0];
      if (!centro) continue;
      const apertura = enMes(mes);
      const t = await prisma.tienda.create({
        data: {
          cliente: "995" + String(n).padStart(3, "0"), codigoTienda: centro.codigo.slice(0, 4) + "8" + String(n).padStart(3, "0"),
          centroBeneficio: centro.codigo.slice(0, 4) + "T8" + String(n).padStart(4, "0"), nombre: `Tienda Nueva ${r.abreviacion} ${n}`,
          puestosPos: entre(2, 4), fechaApertura: apertura, estado: "AC", centroId: centro.id,
          latitud: (2 + azar() * 9).toFixed(6), longitud: (-76.5 + azar() * 3.5).toFixed(6),
        },
      });
      const conCanal = azar() < 0.85;
      const instalacion = conCanal ? sumar(apertura, -entre(2, 10)) : apertura < sumar(hoy, -15) ? sumar(apertura, entre(3, 12)) : null;
      await prisma.servicioConectividad.create({
        data: {
          operadorId: operadores[n % 2].id, idOperador: "SRV-" + digitos(8), tiendaId: t.id, tipoEnlace: "principal", motivo: "apertura",
          contrato: "CT-" + digitos(4), fechaSolicitud: sumar(apertura, -entre(25, 45)), fechaInstalacion: instalacion,
          finPermanencia: instalacion ? sumar(instalacion, 365) : null, estado: instalacion ? "activo" : "en_instalacion", observaciones: MARCA,
        },
      });
      cuenta.aperturas++;
    }
  }

  // 2. Casos de conectividad: unos 80 al mes; los de los últimos días aún abiertos
  const FALLAS = ["Sin servicio", "Intermitencia", "Lentitud", "Sin servicio", "Daño de equipo"];
  const CAUSAS = ["Fibra cortada", "Falla eléctrica", "Equipo del operador", "Mantenimiento del operador", "Daño en la última milla"];
  const ABIERTOS = [["en_validacion_operador", "Operador revisa la última milla"], ["escalado", "Escalado al segundo nivel del operador"], ["visita_programada", "Visita técnica programada"], ["pendiente_tienda", "Esperando que la tienda reinicie el equipo"]];
  const casos = [];
  for (const mes of meses) {
    const total = Math.round(entre(70, 90) * (mes.dias / 30));
    for (let k = 0; k < total; k++) {
      const t = uno(tiendas);
      const apertura = new Date(enMes(mes).getTime() + entre(6 * 60, 21 * 60) * 60000 + 5 * 3600000);
      const reciente = hoy - apertura < 2 * DIA && azar() < 0.6;
      const [estado, avance] = reciente ? uno(ABIERTOS) : ["cerrado", null];
      casos.push({
        ticket: "CAS-H" + String(cuenta.casos + 1).padStart(5, "0"), tiendaId: t.id, servicioId: t.servicios[0]?.id ?? null, tipoFalla: uno(FALLAS),
        fechaApertura: apertura, fechaReporte: new Date(apertura.getTime() + entre(5, 25) * 60000),
        fechaCierre: estado === "cerrado" ? new Date(apertura.getTime() + entre(20, azar() < 0.15 ? 900 : 240) * 60000) : null,
        conmutacion: azar() < 0.6, estado, causaRaiz: estado === "cerrado" ? uno(CAUSAS) : null, validadoTienda: estado === "cerrado",
        ultimoAvance: avance, fechaUltimoAvance: avance ? apertura : null, creadoPorId: gestora.id, creadoEn: apertura,
      });
      cuenta.casos++;
    }
  }
  await prisma.caso.createMany({ data: casos });

  // 3. Compras: unas 30 solicitudes al mes. La gestora revisa por corte (día 15): las de meses anteriores ya están
  //    aprobadas (y casi todas recibidas y entregadas), denegadas o anuladas; las del corte en curso, abiertas.
  const TIPOS_SOL = ["ingreso", "ingreso", "ingreso", "reemplazo", "reemplazo", "encargo_ascenso", "hurto_perdida", "cambio_jd"];
  const EQUIPOS = ["COMPUTADOR PORTATIL", "COMPUTADOR PORTATIL", "COMPUTADOR ESCRITORIO", "MONITOR PC", "DIADEMA", "COMBO MOUSE Y TECLADO", "PDA", "IMPRESORA PRECIOS", "CPU POS", "ESCANER POS"].filter((t) => tipos[t] && modelos.some((m) => m.tipoId === tipos[t]));
  const DIAGS = DIAGNOSTICOS_EQUIPO.filter((g) => g.grupo !== "Sin falla" && g.grupo !== "Hurto o pérdida").flatMap((g) => g.opciones);
  const HURTO = DIAGNOSTICOS_EQUIPO.find((g) => g.grupo === "Hurto o pérdida").opciones;
  const viejos = activos.filter((a) => a.estado === "asignado" && a.finGarantia && a.finGarantia < new Date(`${DESDE}T00:00:00Z`));
  const corteActual = hoy.getUTCDate() > 15 ? new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), 16)) : new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() - 1, 16));
  let ns = 0, ng = 0;

  async function recibirYEntregar(sol, fecha) {
    const r = regionales.find((g) => g.id === sol.regionalId);
    const m = modelos.find((x) => x.tipoId === sol.tipoEquipoId);
    if (!r?.sedes[0] || !m) return;
    const despachado = sumar(fecha, entre(8, 20));
    const recibido = sumar(despachado, entre(1, 3));
    if (recibido >= hoy) {
      // Aún en camino: salió de Despachos pero la regional no ha confirmado
      if (despachado < hoy) {
        const d = await prisma.despacho.create({ data: { guia: "GHIS" + String(++ng).padStart(6, "0"), fechaDespacho: despachado, origen: "mayorista", regionalId: r.id, sedeId: r.sedes[0].id, creadoPorId: gestora.id, creadoEn: despachado } });
        for (let k = 0; k < sol.cantidad; k++) await prisma.despachoItem.create({ data: { despachoId: d.id, modeloId: m.id, serial: serial() } });
        cuenta.despachos++;
      }
      return;
    }
    const d = await prisma.despacho.create({ data: { guia: "GHIS" + String(++ng).padStart(6, "0"), fechaDespacho: despachado, origen: uno(["mayorista", "mayorista", "compra_directa"]), regionalId: r.id, sedeId: r.sedes[0].id, creadoPorId: gestora.id, creadoEn: despachado } });
    cuenta.despachos++;
    const entregar = sumar(recibido, entre(1, 10));
    const entregado = entregar < hoy && azar() < 0.85;
    for (let k = 0; k < sol.cantidad; k++) {
      const nuevo = await prisma.activo.create({
        data: {
          serial: serial(), modeloId: m.id, estado: entregado ? "asignado" : "bodega", tipoUbicacion: entregado && sol.tiendaId ? "tienda" : "sede",
          tiendaId: entregado ? sol.tiendaId : null, sedeId: entregado && sol.tiendaId ? null : r.sedes[0].id, regionalId: r.id,
          responsable: entregado ? sol.usuarioDestino : null, cargoResponsable: entregado ? sol.cargo : null,
          fechaCompra: sumar(despachado, -entre(2, 6)), inicioGarantia: sumar(despachado, -2), finGarantia: sumar(despachado, 3 * 365), observaciones: MARCA,
        },
      });
      const mov = { activoId: nuevo.id, usuarioId: gestora.id, regionalOrigenId: r.id, regionalDestinoId: r.id, ticket: sol.ticket, observaciones: MARCA };
      await prisma.movimiento.create({ data: { ...mov, tipo: "entrada", fecha: recibido, sedeDestinoId: r.sedes[0].id } });
      cuenta.movimientos++;
      if (entregado) {
        await prisma.movimiento.create({ data: { ...mov, tipo: "asignacion", fecha: entregar, sedeOrigenId: r.sedes[0].id, tiendaDestinoId: sol.tiendaId, responsableNuevo: sol.usuarioDestino } });
        cuenta.movimientos++;
      }
      await prisma.despachoItem.create({ data: { despachoId: d.id, modeloId: m.id, serial: nuevo.serial, estado: "recibido", sinDanos: true, funciona: true, accesoriosCompletos: true, recibidoPorId: gestora.id, fechaRecepcion: recibido, activoId: nuevo.id } });
      await prisma.entregaSolicitud.create({ data: { solicitudId: sol.id, activoId: nuevo.id, fechaRecepcion: recibido, fechaEntrega: entregado ? entregar : null, actaFirmada: entregado && azar() < 0.8 } });
      cuenta.recibidos++;
      if (entregado) cuenta.entregados++;
    }
    await prisma.solicitud.update({ where: { id: sol.id }, data: { estado: entregado ? "cerrada" : "recibida" } });
  }

  for (const mes of meses) {
    const total = Math.round(entre(26, 34) * (mes.dias / 30));
    for (let k = 0; k < total; k++) {
      ns++;
      const r = regionales[ns % regionales.length];
      const fecha = enMes(mes);
      const tipo = uno(TIPOS_SOL);
      const equipo = uno(EQUIPOS);
      const deTienda = ["PDA", "IMPRESORA PRECIOS", "CPU POS", "ESCANER POS"].includes(equipo);
      const tienda = deTienda ? uno(tiendas.filter((t) => t.centro.regionalId === r.id).concat(tiendas).slice(0, 40)) : null;
      const usuarioDestino = deTienda ? null : `usuario.ficticio${String(700 + ns)}@superm.example`;
      const cantidad = !deTienda && tipo === "ingreso" && azar() < 0.15 ? entre(2, 4) : 1;
      const base = { tipo, usuarioDestino };
      const creadoEn = new Date(fecha.getTime() + entre(13, 23) * 3600000);
      const revisada = creadoEn < corteActual;
      const suerte = azar();
      const estado = !revisada ? "abierta" : suerte < 0.08 ? "denegada" : suerte < 0.12 ? "anulada" : "aprobada";
      const sol = await prisma.solicitud.create({
        data: {
          ticket: "REQ-" + String(40000 + ns), regionalId: r.id, tiendaId: tienda?.id ?? null, tipoEquipoId: tipos[equipo], cantidad, tipo,
          deuda: tipo === "ingreso" && azar() < 0.1, soportes: soportesCompra(base).filter((x) => !x.opcional).map((x) => x.clave),
          usuarioDestino, cargo: usuarioDestino ? uno(cargos.length ? cargos : ["Analista administrativo"]) : null,
          diagnostico: tipo === "hurto_perdida" ? uno(HURTO) : ["reemplazo", "cambio_jd"].includes(tipo) ? uno(DIAGS) : null,
          estado, fecha, creadoEn, observaciones: MARCA, creadoPorId: admin.id,
          ...(estado === "denegada" ? { motivoDenegacion: uno(["Faltan soportes en el ticket", "Ticket incorrecto", "El cargo no tiene derecho a este equipo"]) } : {}),
          ...(revisada && estado !== "anulada" ? { revisadaPorId: gestora.id, revisadaEn: sumar(creadoEn, entre(1, 6)) } : {}),
        },
      });
      if (estado === "aprobada") {
        await prisma.solicitud.update({ where: { id: sol.id }, data: { verificacion: Object.fromEntries(verificacionesCompra(sol).map((v) => [v.clave, true])) } });
        await recibirYEntregar(sol, sumar(creadoEn, entre(3, 10)));
      }
      cuenta.solicitudes++;
    }
    // Renovación por obsolescencia: de 4 a 7 al mes, sin revisión
    for (let k = 0, t = Math.round(entre(4, 7) * (mes.dias / 30)); k < t && viejos.length; k++) {
      ns++;
      const a = viejos.splice(Math.floor(azar() * viejos.length), 1)[0];
      const fecha = enMes(mes);
      const sol = await prisma.solicitud.create({
        data: {
          ticket: "REQ-" + String(40000 + ns), regionalId: a.regionalId, tiendaId: a.tiendaId, tipoEquipoId: a.modelo.tipoId, cantidad: 1,
          tipo: "renovacion_obsolescencia", usuarioDestino: a.responsable ?? (a.tiendaId ? null : "usuario.ficticio99@superm.example"), activoActualId: a.id,
          diagnostico: uno(["Equipo obsoleto, lentitud", "Fuera de garantía, fallas recurrentes", "No soporta la versión actual del sistema"]),
          estado: "aprobada", fecha, creadoEn: new Date(fecha.getTime() + 15 * 3600000), observaciones: MARCA, creadoPorId: admin.id,
        },
      });
      await recibirYEntregar(sol, sumar(fecha, entre(5, 15)));
      cuenta.renovaciones++;
    }
  }

  // 4. Activos: traslados entre tiendas y envíos a reparación (con su retorno) cada mes
  const enTienda = activos.filter((a) => a.estado === "asignado" && a.tiendaId);
  const movs = [];
  for (const mes of meses) {
    for (let k = 0, t = Math.round(entre(30, 45) * (mes.dias / 30)); k < t; k++) {
      const a = uno(enTienda);
      const otra = uno(tiendas.filter((x) => x.id !== a.tiendaId));
      movs.push({ activoId: a.id, tipo: "traslado", fecha: new Date(enMes(mes).getTime() + 15 * 3600000), tiendaOrigenId: otra.id, tiendaDestinoId: a.tiendaId, regionalOrigenId: otra.centro.regionalId, regionalDestinoId: a.regionalId, ticket: "REQ-" + digitos(6), usuarioId: gestora.id, observaciones: MARCA });
    }
    for (let k = 0, t = Math.round(entre(12, 20) * (mes.dias / 30)); k < t; k++) {
      const a = uno(enTienda);
      const r = regionales.find((g) => g.id === a.regionalId);
      const envio = new Date(enMes(mes, 3).getTime() + 14 * 3600000);
      const retorno = sumar(envio, entre(4, 18));
      const ticket = "INC-" + digitos(6);
      movs.push({ activoId: a.id, tipo: "envio_reparacion", fecha: envio, tiendaOrigenId: a.tiendaId, sedeDestinoId: r?.sedes[0]?.id ?? null, regionalOrigenId: a.regionalId, regionalDestinoId: a.regionalId, ticket, usuarioId: gestora.id, observaciones: MARCA });
      if (retorno < hoy) movs.push({ activoId: a.id, tipo: "retorno_reparacion", fecha: retorno, sedeOrigenId: r?.sedes[0]?.id ?? null, tiendaDestinoId: a.tiendaId, regionalOrigenId: a.regionalId, regionalDestinoId: a.regionalId, ticket, usuarioId: gestora.id, observaciones: MARCA });
    }
  }
  await prisma.movimiento.createMany({ data: movs });
  cuenta.movimientos += movs.length;

  console.log(`Historial desde ${DESDE}: ${cuenta.aperturas} aperturas, ${cuenta.casos} casos de conectividad, ${cuenta.solicitudes} solicitudes de compra y ${cuenta.renovaciones} de renovación, ${cuenta.despachos} despachos, ${cuenta.recibidos} equipos recibidos (${cuenta.entregados} entregados) y ${cuenta.movimientos} movimientos de activos.`);
}

try {
  await main();
} finally {
  await prisma.$disconnect();
}
