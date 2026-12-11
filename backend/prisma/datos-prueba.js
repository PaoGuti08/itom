// Datos FICTICIOS para probar ITOM (trabajo de grado).
// Se pueden ejecutar muchas veces: borra y vuelve a crear solo los datos de prueba.
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { corteDe, verificacionesCompra, soportesCompra, CON_EQUIPO_ANTERIOR, DIAGNOSTICOS_EQUIPO } from "../src/lib/compras.js";

const prisma = new PrismaClient();
const MARCA = "Dato de prueba";

// Números "aleatorios" repetibles: siempre salen los mismos datos
let semilla = 2026;
function azar() {
  semilla = (semilla * 1103515245 + 12345) % 2147483648;
  return semilla / 2147483648;
}
const entero = (min, max) => min + Math.floor(azar() * (max - min + 1));
const digitos = (n) => Array.from({ length: n }, () => entero(0, 9)).join("");
const letras = (n) => Array.from({ length: n }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789"[entero(0, 33)]).join("");
const sumarDias = (fecha, dias) => new Date(fecha.getTime() + dias * 86400000);

// Cantidades: abundantes, para probar listas, paginación, filtros e informes con volumen
const TIENDAS_POR_REGIONAL = 10;
const ACTIVOS = 600;
const SOLICITUDES_COMPRA = 60; // en los últimos 6 meses
const RENOVACIONES = 15;
const CASOS_BACKLOG = 400;
const CORTES_BACKLOG = 4; // reportes semanales

// [tipo, fabricante, modelo, descripción, inalámbrico, cómo se ve su serial]
const modelos = [
  ["CPU POS", "WINCOR", "BEETLE-M3", "Beetle /M-III", false, () => "53R" + digitos(7)],
  ["ESCANER POS", "ZEBRA", "DS2208", "Zebra DS2208", false, () => "2122" + digitos(10)],
  ["PDA", "ZEBRA", "TC15", "Zebra TC15", false, () => "S" + digitos(14)],
  ["IMPRESORA PRECIOS", "ZEBRA", "ZD621", "Zebra ZD621", false, () => "D4J" + digitos(9)],
  ["COMPUTADOR ESCRITORIO", "LENOVO", "11JQSB2J00", "ThinkCentre M70q", false, () => "MZ0" + letras(5)],
  ["COMPUTADOR PORTATIL", "LENOVO", "21M4S11M00", "ThinkPad E14", false, () => "PF" + letras(6)],
  ["CELULAR", "SAMSUNG", "SM-A256", "Galaxy A25", false, () => "R" + letras(10)],
  ["MONITOR PC", "LENOVO", "E22-40", "ThinkVision E22-40", false, () => "V9" + letras(6)],
  ["COMBO MOUSE Y TECLADO", "LOGITECH", "MK270", "Combo inalámbrico MK270", true, () => "2236" + letras(8)],
  ["MERAKI", "CISCO", "MX67", "Meraki MX67", false, () => "Q2" + letras(2) + "-" + letras(4) + "-" + letras(4)],
];

// Borra los datos ficticios anteriores: todo lo marcado y todo lo que cuelga de las tiendas ficticias
// (cliente 99...), aunque se haya creado a mano en ITOM al probar (activos, movimientos, solicitudes, casos...).
async function limpiar() {
  // También los reportes diarios de backlog-historial.js, que comparten fechas con estos
  await prisma.corteBacklog.deleteMany({ where: { OR: [{ archivo: { startsWith: "reporte-casos-prueba" } }, { archivo: { startsWith: "casos-ficticios-" } }] } });
  await prisma.$transaction([
    prisma.$executeRaw`CREATE TEMP TABLE t99 ON COMMIT DROP AS SELECT id FROM tienda WHERE cliente LIKE '99%'`,
    prisma.$executeRaw`CREATE TEMP TABLE a99 ON COMMIT DROP AS SELECT id FROM activo WHERE observaciones = ${MARCA} OR tienda_id IN (SELECT id FROM t99)`,
    prisma.$executeRaw`CREATE TEMP TABLE s99 ON COMMIT DROP AS SELECT id FROM solicitud
      WHERE observaciones = ${MARCA} OR tienda_id IN (SELECT id FROM t99) OR activo_actual_id IN (SELECT id FROM a99)`,
    prisma.$executeRaw`DELETE FROM entrega_solicitud WHERE solicitud_id IN (SELECT id FROM s99) OR activo_id IN (SELECT id FROM a99)`,
    prisma.$executeRaw`DELETE FROM solicitud WHERE id IN (SELECT id FROM s99)`,
    prisma.$executeRaw`DELETE FROM movimiento WHERE activo_id IN (SELECT id FROM a99)
      OR tienda_origen_id IN (SELECT id FROM t99) OR tienda_destino_id IN (SELECT id FROM t99)`,
    // Despachos ficticios de compras (guía GFIC…): recibidos y en camino
    prisma.$executeRaw`DELETE FROM despacho_item WHERE activo_id IN (SELECT id FROM a99) OR despacho_id IN (SELECT id FROM despacho WHERE guia LIKE 'GFIC%')`,
    prisma.$executeRaw`DELETE FROM despacho WHERE guia LIKE 'GFIC%' AND NOT EXISTS (SELECT 1 FROM despacho_item i WHERE i.despacho_id = despacho.id)`,
    prisma.$executeRaw`DELETE FROM activo WHERE id IN (SELECT id FROM a99)`,
    prisma.$executeRaw`DELETE FROM caso WHERE tienda_id IN (SELECT id FROM t99)`,
    prisma.$executeRaw`DELETE FROM servicio_conectividad WHERE tienda_id IN (SELECT id FROM t99)`,
    // POS en falla de las tiendas ficticias (las crea npm run historial-pos); su detalle se borra en cascada
    prisma.$executeRaw`DELETE FROM novedad_pos WHERE tienda_id IN (SELECT id FROM t99)`,
    prisma.$executeRaw`DELETE FROM cambio_tienda WHERE tienda_id IN (SELECT id FROM t99)`,
    prisma.$executeRaw`DELETE FROM traslado_tienda WHERE tienda_id IN (SELECT id FROM t99)`,
    prisma.$executeRaw`DELETE FROM ubicacion_por_confirmar WHERE tienda_id IN (SELECT id FROM t99)`,
    prisma.$executeRaw`DELETE FROM tienda WHERE id IN (SELECT id FROM t99)`,
  ]);
}

async function main() {
  await limpiar();

  const admin = await prisma.usuario.findFirst({ where: { esAdmin: true }, orderBy: { id: "asc" } });
  if (!admin) throw new Error("Primero cree el usuario administrador");

  // Modelos de equipo
  const modelosBD = [];
  for (const [tipoNombre, fabricante, modelo, descripcion, inalambrico, serial] of modelos) {
    const tipo = await prisma.tipoEquipo.findUnique({ where: { nombre: tipoNombre } });
    const m = await prisma.modeloEquipo.upsert({
      where: { tipoId_modelo: { tipoId: tipo.id, modelo } },
      update: { fabricante, descripcion, inalambrico },
      create: { tipoId: tipo.id, fabricante, modelo, descripcion, inalambrico },
    });
    modelosBD.push({ ...m, tipoNombre, serial });
  }
  const modelo = (tipo) => modelosBD.find((m) => m.tipoNombre === tipo);
  // Seriales nuevos que no choquen con ningún activo de la base (también los creados a mano)
  // (serial, IMEI y activo fijo son únicos)
  const existentes = await prisma.activo.findMany({ select: { serial: true, imei: true, activoFijo: true } });
  const usados = new Set(existentes.flatMap((x) => [x.serial, x.imei, x.activoFijo]).filter(Boolean));
  const unico = (generar) => {
    let v;
    do v = generar(); while (usados.has(v));
    usados.add(v);
    return v;
  };
  const serialUnico = (m) => unico(m.serial);
  const imeiUnico = () => unico(() => "35" + digitos(13));
  let siguienteAF = 2080000;
  const activoFijoUnico = () => unico(() => String((siguienteAF += 37)));

  // Tiendas ficticias por regional, en el primer centro de cada una
  const regionales = await prisma.regional.findMany({
    orderBy: { codigo: "asc" },
    include: { centros: { orderBy: { codigo: "asc" }, take: 1 }, sedes: { where: { tipo: "cedi" } } },
  });
  if (!regionales.length) throw new Error("No hay regionales en la base. Ejecuta primero: node prisma/seed.js");
  // Si a una regional le falta el centro o el CEDI (bases cargadas sin el seed completo), se le crea uno ficticio
  for (const r of regionales) {
    if (!r.centros.length) {
      r.centros = [await prisma.centro.upsert({
        where: { codigo: "9" + String(r.id).padStart(3, "0") }, update: {},
        create: { codigo: "9" + String(r.id).padStart(3, "0"), nombre: `Centro Prueba ${r.abreviacion}`, regionalId: r.id },
      })];
    }
    if (!r.sedes.length) {
      r.sedes = [await prisma.sede.upsert({
        where: { regionalId_nombre: { regionalId: r.id, nombre: `CEDI ${r.abreviacion}` } }, update: { tipo: "cedi" },
        create: { nombre: `CEDI ${r.abreviacion}`, tipo: "cedi", regionalId: r.id },
      })];
    }
  }
  const hoy = new Date();
  // Estados de tienda: la mayoría activas (AC); en una regional de cada dos hay una cerrada definitivamente (CE)
  // y en una de cada tres una cerrada temporalmente (CT, por ejemplo por remodelación)
  let n = 0;
  for (const [ir, r] of regionales.entries()) {
    r.tiendas = [];
    for (let k = 1; k <= TIENDAS_POR_REGIONAL; k++) {
      n++;
      const centro = r.centros[0];
      const estado = k === 5 && ir % 2 === 0 ? "CE" : k === 6 && ir % 3 === 0 ? "CT" : "AC";
      const fechaCierre = estado === "CE" ? sumarDias(hoy, -entero(60, 500)) : estado === "CT" ? sumarDias(hoy, -entero(3, 25)) : null;
      r.tiendas.push(
        await prisma.tienda.create({
          data: {
            cliente: "99" + String(n).padStart(3, "0"),
            codigoTienda: centro.codigo + "9" + String(n).padStart(3, "0"),
            centroBeneficio: centro.codigo + "T9" + String(n).padStart(4, "0"),
            nombre: `Tienda Prueba ${r.abreviacion} ${k}`,
            puestosPos: entero(2, 4),
            fechaApertura: new Date(Date.UTC(entero(2012, 2020), entero(0, 11), entero(1, 28))),
            estado, fechaCierre, centroId: centro.id,
            // Coordenadas ficticias dentro de Colombia (unas pocas sin coordenadas, para la alerta del maestro)
            ...(k === 3 ? {} : { latitud: (2 + ((ir * 0.97 + k * 0.13) % 9)).toFixed(6), longitud: (-76.5 + ((ir * 0.41 + k * 0.07) % 3.5)).toFixed(6) }),
          },
        })
      );
    }
  }

  // Activos en distintos estados y ubicaciones
  let activos = 0;
  let movimientos = 0;
  for (let i = 0; i < ACTIVOS; i++) {
    const r = regionales[i % regionales.length];
    const cedi = r.sedes[0];
    const abiertas = r.tiendas.filter((t) => t.estado !== "CE"); // una tienda cerrada ya no tiene equipos
    const tienda = abiertas[Math.floor(i / regionales.length) % abiertas.length];
    const persona = `usuario.ficticio${String(i + 1).padStart(3, "0")}@superm.example`; // el responsable siempre es el correo
    const caso = i % 10;

    let tipo, estado, ubicacion, responsable = null, cargo = null;
    if (caso <= 1) [tipo, estado, ubicacion] = ["CPU POS", "asignado", "tienda"];
    else if (caso === 2) [tipo, estado, ubicacion] = [i % 20 === 2 ? "ESCANER POS" : "MERAKI", "asignado", "tienda"];
    else if (caso === 3) [tipo, estado, ubicacion] = ["PDA", "asignado", "tienda"];
    else if (caso === 4) [tipo, estado, ubicacion] = ["IMPRESORA PRECIOS", "asignado", "tienda"];
    else if (caso === 5) [tipo, estado, ubicacion, responsable, cargo] = ["COMPUTADOR ESCRITORIO", "asignado", "sede", persona, "Analista administrativo"];
    else if (caso === 6) [tipo, estado, ubicacion, responsable, cargo] = ["COMPUTADOR PORTATIL", "asignado", "rodamiento", persona, "Jefe de zona"];
    else if (caso === 7) [tipo, estado, ubicacion, responsable, cargo] = ["CELULAR", "asignado", "rodamiento", persona, "Jefe de zona"];
    else if (caso === 8) [tipo, estado, ubicacion] = [i % 20 === 8 ? "COMPUTADOR ESCRITORIO" : "COMBO MOUSE Y TECLADO", "bodega", "sede"];
    else [tipo, estado, ubicacion] = i < 25 ? ["PDA", "en_reparacion", "sede"] : ["MONITOR PC", "retirado", null];

    const m = modelo(tipo);
    const esComputador = tipo.startsWith("COMPUTADOR");
    const compra = new Date(Date.UTC(entero(2019, 2025), entero(0, 11), entero(1, 28)));
    const enTienda = ubicacion === "tienda";
    const enSede = ubicacion === "sede";

    const activo = await prisma.activo.create({
      data: {
        serial: serialUnico(m),
        imei: ["PDA", "CELULAR"].includes(tipo) ? imeiUnico() : null,
        activoFijo: ["COMBO MOUSE Y TECLADO"].includes(tipo) ? null : activoFijoUnico(),
        modeloId: m.id,
        estado,
        tipoUbicacion: ubicacion,
        tiendaId: enTienda ? tienda.id : null,
        sedeId: enSede ? cedi.id : null,
        regionalId: r.id,
        responsable,
        cargoResponsable: cargo,
        centroCosto: enTienda ? tienda.codigoTienda : enSede ? r.centros[0].codigo + "0900" : null,
        fechaCompra: compra,
        inicioGarantia: compra,
        finGarantia: sumarDias(compra, 3 * 365),
        finLeasing: tipo === "COMPUTADOR PORTATIL" ? sumarDias(compra, 4 * 365) : null,
        ultimoLoginUsuario: esComputador && estado === "asignado" ? `usuario.ficticio${String(i + 1).padStart(2, "0")}` : null,
        ultimoLoginFecha: esComputador && estado === "asignado" ? sumarDias(hoy, -entero(0, 20)) : null,
        observaciones: MARCA,
      },
    });
    activos++;

    // Historial: entrada al CEDI, asignación y, según el caso, reparación o retiro
    const comunes = { activoId: activo.id, usuarioId: admin.id, regionalOrigenId: r.id, regionalDestinoId: r.id, observaciones: MARCA };
    const historial = [{ tipo: "entrada", fecha: compra, sedeDestinoId: cedi.id, ticket: "REQ-" + digitos(5) }];
    if (estado !== "bodega") {
      historial.push({
        tipo: "asignacion",
        fecha: sumarDias(compra, entero(3, 20)),
        sedeOrigenId: cedi.id,
        tiendaDestinoId: enTienda || tipo === "PDA" || tipo === "MONITOR PC" ? tienda.id : null,
        sedeDestinoId: ubicacion === "sede" && tipo !== "PDA" ? cedi.id : null,
        responsableNuevo: responsable,
        ticket: "REQ-" + digitos(5),
      });
    }
    if (estado === "en_reparacion") {
      historial.push({ tipo: "envio_reparacion", fecha: sumarDias(hoy, -entero(2, 15)), tiendaOrigenId: tienda.id, sedeDestinoId: cedi.id, ticket: "INC-" + digitos(5) });
    }
    if (estado === "retirado") {
      historial.push({ tipo: "retiro", fecha: sumarDias(hoy, -entero(10, 90)), tiendaOrigenId: tienda.id, ticket: "INC-" + digitos(5) });
    }
    for (const mov of historial) {
      await prisma.movimiento.create({ data: { ...comunes, ...mov } });
      movimientos++;
    }
  }

  // Conectividad: cada tienda tiene un canal principal y la mitad también uno de respaldo;
  // algunos casos cerrados (con su duración) y otros abiertos.
  const operadores = await prisma.operador.findMany({ orderBy: { id: "asc" } });
  const tiendas = regionales.flatMap((r) => r.tiendas);
  // Tienda cerrada definitivamente: servicios cancelados al cierre; temporalmente: suspendidos
  const estadoServicio = (t) => (t.estado === "CE" ? { estado: "cancelado", fechaCancelacion: t.fechaCierre } : t.estado === "CT" ? { estado: "suspendido" } : { estado: "activo" });
  // Historial del cambio de estado (como lo registraría el cargue del maestro de tiendas)
  for (const t of tiendas.filter((x) => x.estado !== "AC")) {
    await prisma.cambioTienda.create({ data: { tiendaId: t.id, campo: "estado", anterior: "AC", nuevo: t.estado, fecha: new Date(t.fechaCierre.getTime() + 14 * 3600000), autorId: admin.id } });
  }
  let servicios = 0;
  let casos = 0;
  for (const [i, t] of tiendas.entries()) {
    const instalado = sumarDias(hoy, -entero(200, 1500));
    const principal = await prisma.servicioConectividad.create({
      data: {
        operadorId: operadores[i % 2].id, idOperador: "SRV-" + digitos(8), tiendaId: t.id,
        tipoEnlace: "principal", motivo: "apertura", contrato: "CT-" + digitos(4),
        fechaSolicitud: sumarDias(instalado, -entero(20, 45)), fechaInstalacion: instalado,
        finPermanencia: sumarDias(instalado, 365), observaciones: MARCA, ...estadoServicio(t),
      },
    });
    servicios++;
    if (i % 2 === 0) {
      await prisma.servicioConectividad.create({
        data: {
          operadorId: operadores[2 + (i % 3)].id, idOperador: "SRV-" + digitos(8), tiendaId: t.id,
          tipoEnlace: i % 4 === 0 ? "satelital" : "respaldo", motivo: "migracion",
          fechaInstalacion: sumarDias(instalado, entero(30, 150)), observaciones: MARCA, ...estadoServicio(t),
        },
      });
      servicios++;
    }
    if (t.estado === "CE") continue; // cerrada: sin casos recientes
    // Casos cerrados en los últimos tres meses (de 1 a 4 por tienda) y uno abierto cada tres tiendas
    for (let k = 0, total = entero(1, 4); k < total; k++) {
    const apertura = new Date(hoy.getTime() - entero(3, 90) * 86400000 - entero(0, 600) * 60000);
    await prisma.caso.create({
      data: {
        ticket: "CAS-" + String(10000 + i * 10 + k), tiendaId: t.id, servicioId: principal.id,
        tipoFalla: ["Sin servicio", "Intermitencia", "Lentitud"][(i + k) % 3], fechaApertura: apertura,
        fechaReporte: new Date(apertura.getTime() + 10 * 60000),
        fechaCierre: new Date(apertura.getTime() + entero(20, 150) * 60000),
        conmutacion: i % 2 === 0, estado: "cerrado", causaRaiz: ["Fibra cortada", "Falla eléctrica", "Equipo del operador"][(i + k) % 3],
        validadoTienda: true, creadoPorId: admin.id,
      },
    });
    casos++;
    }
    if (i % 3 === 0) {
      const abierto = new Date(hoy.getTime() - entero(2, 40) * 3600000);
      await prisma.caso.create({
        data: {
          ticket: "CAS-" + String(20000 + i), tiendaId: t.id, servicioId: principal.id, tipoFalla: "Sin servicio",
          fechaApertura: abierto, fechaReporte: new Date(abierto.getTime() + 15 * 60000), conmutacion: i % 2 === 0,
          estado: "en_validacion_operador", ultimoAvance: "Operador revisa la última milla", fechaUltimoAvance: abierto,
          creadoPorId: admin.id,
        },
      });
      casos++;
    }
  }

  // Compras: solicitudes ficticias; las de renovación salen de equipos fuera de garantía.
  const tipos = Object.fromEntries((await prisma.tipoEquipo.findMany()).map((t) => [t.nombre, t.id]));
  const viejos = await prisma.activo.findMany({
    where: { observaciones: MARCA, estado: "asignado", finGarantia: { lt: hoy } },
    include: { modelo: true }, take: RENOVACIONES, orderBy: { id: "asc" },
  });
  // Solicitudes de compra (otros activos) repartidas en los últimos tres meses (varios cortes del día 15)
  // Igual que celulares: tipo de solicitud (no motivo), deuda en algunos ingresos, equipo anterior con diagnóstico
  // en reemplazo y hurto/pérdida, y los soportes del ticket marcados
  const TIPOS_SOL = ["ingreso", "ingreso", "reemplazo", "reemplazo", "encargo_ascenso", "hurto_perdida", "cambio_jd"];
  const TIPOS_COMPRA = ["COMPUTADOR PORTATIL", "COMPUTADOR ESCRITORIO", "DIADEMA", "MONITOR PC", "COMBO MOUSE Y TECLADO", "PDA", "IMPRESORA PRECIOS", "CPU POS", "ESCANER POS"].filter((t) => tipos[t]);
  const DIAGS = DIAGNOSTICOS_EQUIPO.filter((g) => g.grupo !== "Sin falla" && g.grupo !== "Hurto o pérdida").flatMap((g) => g.opciones);
  const DIAG_HURTO = DIAGNOSTICOS_EQUIPO.find((g) => g.grupo === "Hurto o pérdida").opciones;
  const enSolicitud = new Set(viejos.map((a) => a.id));
  const disponibles = (await prisma.activo.findMany({ where: { observaciones: MARCA, estado: "asignado" }, include: { modelo: true }, orderBy: { id: "asc" } }))
    .filter((a) => !enSolicitud.has(a.id));
  const cargosBD = await prisma.cargoEmpresa.findMany({ select: { nombre: true }, orderBy: { id: "asc" } });
  const pedidos = Array.from({ length: SOLICITUDES_COMPRA }, (_, i) => [TIPOS_SOL[entero(0, TIPOS_SOL.length - 1)], TIPOS_COMPRA[i % TIPOS_COMPRA.length], azar() < 0.2 ? entero(2, 4) : 1]);
  const solicitudes = [];
  for (const [i, [tipoSol, tipo, cant]] of pedidos.entries()) {
    let r = regionales[i % regionales.length];
    let tipoSolicitud = tipoSol, cantidad = cant, anterior = null;
    if (CON_EQUIPO_ANTERIOR.includes(tipoSolicitud)) {
      anterior = disponibles.find((a) => !enSolicitud.has(a.id) && a.modelo.tipoId === tipos[tipo] && a.regionalId === r.id)
        ?? disponibles.find((a) => !enSolicitud.has(a.id) && a.modelo.tipoId === tipos[tipo]);
      if (anterior) { enSolicitud.add(anterior.id); r = regionales.find((g) => g.id === anterior.regionalId) ?? r; cantidad = 1; }
      else tipoSolicitud = "ingreso";
    }
    // Equipo de tienda (POS, escáner…) sin responsable: va para la tienda, sin usuario
    const usuarioDestino = anterior ? (anterior.responsable ?? (anterior.tiendaId ? null : `usuario.ficticio${String(600 + i)}@superm.example`)) : `usuario.ficticio${String(600 + i)}@superm.example`;
    const soportes = soportesCompra({ tipo: tipoSolicitud, usuarioDestino }).filter((x) => !x.opcional).map((x) => x.clave);
    solicitudes.push(await prisma.solicitud.create({
      data: {
        ticket: "REQ-" + String(30000 + i), regionalId: r.id, tiendaId: anterior?.tiendaId ?? null, tipoEquipoId: tipos[tipo], cantidad,
        tipo: tipoSolicitud, deuda: tipoSolicitud === "ingreso" && i % 4 === 1, soportes,
        usuarioDestino, cargo: usuarioDestino ? (anterior?.cargoResponsable ?? cargosBD[i % cargosBD.length]?.nombre ?? "Cargo de prueba") : null,
        activoActualId: anterior?.id ?? null,
        diagnostico: anterior ? (tipoSolicitud === "hurto_perdida" ? DIAG_HURTO[i % DIAG_HURTO.length] : DIAGS[i % DIAGS.length]) : null,
        fecha: sumarDias(hoy, -Math.round((i * 180) / pedidos.length) - entero(0, 2)), observaciones: MARCA, creadoPorId: admin.id,
      },
    }));
  }
  for (const [i, a] of viejos.entries()) {
    solicitudes.push(await prisma.solicitud.create({
      data: {
        ticket: "REQ-" + String(31000 + i), regionalId: a.regionalId, tiendaId: a.tiendaId, tipoEquipoId: a.modelo.tipoId, cantidad: 1,
        tipo: "renovacion_obsolescencia", usuarioDestino: a.responsable ?? null, activoActualId: a.id,
        diagnostico: "Equipo obsoleto, lentitud", fecha: sumarDias(hoy, -entero(5, 40)), observaciones: MARCA, creadoPorId: admin.id,
        estado: "aprobada", // la renovación va aparte de Compras: sin revisión
        ...(a.tiendaId || a.responsable ? {} : { usuarioDestino: "usuario.ficticio99@superm.example" }),
      },
    }));
  }
  // Revisión de la gestora por corte mensual (día 15): del corte ya cerrado hay aprobadas, una denegada
  // y otras por revisar; las del corte en curso siguen abiertas. La renovación no pasa por revisión.
  const { inicio } = corteDe();
  const inicioAnterior = corteDe(new Date(inicio.getTime() - 1)).inicio; // inicio del corte ya cerrado
  const revisadas = { aprobadas: 0, denegadas: 0, recibidas: 0 };
  for (const [i, x] of solicitudes.entries()) {
    const creadoEn = new Date(x.fecha.getTime() + 15 * 3600000);
    const data = { creadoEn };
    const pendiente = creadoEn >= inicioAnterior && i % 3 === 2; // del corte ya cerrado, algunas siguen por revisar
    if (x.tipo !== "renovacion_obsolescencia" && creadoEn < inicio && !pendiente) {
      const denegar = i % 7 === 3;
      Object.assign(data, denegar
        ? { estado: "denegada", motivoDenegacion: ["Faltan soportes en el ticket", "Ticket incorrecto"][i % 2] }
        : { estado: "aprobada", verificacion: Object.fromEntries(verificacionesCompra(x).map((v) => [v.clave, true])) }, { revisadaPorId: admin.id, revisadaEn: new Date(Math.min(Date.now(), corteDe(creadoEn).cierre.getTime() + 10 * 3600000)) });
      revisadas[denegar ? "denegadas" : "aprobadas"]++;
    }
    // Algunas por revisar ya tienen checks a medias (la gestora empezó a revisarlas)
    if (!data.estado && x.tipo !== "renovacion_obsolescencia" && i % 2 === 0) data.verificacion = { [verificacionesCompra(x)[0].clave]: true };
    await prisma.solicitud.update({ where: { id: x.id }, data });
    // Algunas aprobadas ya recibieron sus equipos: equipos nuevos que entran al CEDI de la regional (en bodega)
    const m = modelosBD.find((mo) => mo.tipoId === x.tipoEquipoId);
    if ((data.estado ?? x.estado) === "aprobada" && i % 2 === 0 && m) { // también renovaciones (ya van aprobadas)
      const r = regionales.find((g) => g.id === x.regionalId);
      const base = x.tipo === "renovacion_obsolescencia" ? x.fecha : new Date(Math.min(Date.now(), corteDe(creadoEn).cierre.getTime()));
      const llegada = sumarDias(base, entero(6, 14));
      const recepcion = new Date((llegada > hoy ? sumarDias(hoy, -1) : llegada).toISOString().slice(0, 10) + "T00:00:00Z");
      // Comprado → despachado (sale de Despachos con su guía) → recibido en el CEDI de la regional
      // Las fechas siempre en orden: solicitado < comprado < despachado < recibido
      const despachado = sumarDias(recepcion, -entero(1, 2));
      let comprado = sumarDias(despachado, -entero(3, 10));
      if (comprado <= x.fecha) comprado = sumarDias(x.fecha, 1);
      if (comprado >= despachado) continue; // muy reciente: aún no llega
      const despacho = await prisma.despacho.create({
        data: { guia: "GFIC" + digitos(6), fechaDespacho: despachado, origen: "mayorista", regionalId: r.id, sedeId: r.sedes[0].id, creadoPorId: admin.id },
      });
      for (let k = 0; k < x.cantidad; k++) {
        const nuevo = await prisma.activo.create({
          data: {
            serial: serialUnico(m), modeloId: m.id, estado: "bodega", tipoUbicacion: "sede", sedeId: r.sedes[0].id, regionalId: r.id,
            fechaCompra: comprado, inicioGarantia: comprado, finGarantia: sumarDias(comprado, 3 * 365), observaciones: MARCA,
            imei: ["PDA", "CELULAR"].includes(m.tipoNombre) ? imeiUnico() : null,
          },
        });
        await prisma.movimiento.create({
          data: { activoId: nuevo.id, tipo: "entrada", fecha: recepcion, sedeDestinoId: r.sedes[0].id, ticket: x.ticket, usuarioId: admin.id, regionalDestinoId: r.id, observaciones: MARCA },
        });
        await prisma.despachoItem.create({
          data: { despachoId: despacho.id, modeloId: m.id, serial: nuevo.serial, estado: "recibido", sinDanos: true, funciona: true, accesoriosCompletos: true, recibidoPorId: admin.id, fechaRecepcion: recepcion, activoId: nuevo.id, imei: nuevo.imei },
        });
        await prisma.entregaSolicitud.create({ data: { solicitudId: x.id, activoId: nuevo.id, fechaRecepcion: recepcion } });
      }
      await prisma.solicitud.update({ where: { id: x.id }, data: { estado: "recibida" } });
      revisadas.recibidas++;
    }
    // Otras aprobadas ya salieron de Despachos y van en camino: la regional aún no confirma la recepción
    else if ((data.estado ?? x.estado) === "aprobada" && i % 4 === 1 && m) {
      const r = regionales.find((g) => g.id === x.regionalId);
      const despacho = await prisma.despacho.create({
        data: { guia: "GFIC" + digitos(6), fechaDespacho: sumarDias(hoy, -entero(1, 5)), origen: "mayorista", regionalId: r.id, sedeId: r.sedes[0].id, creadoPorId: admin.id },
      });
      for (let k = 0; k < x.cantidad; k++) {
        await prisma.despachoItem.create({ data: { despachoId: despacho.id, modeloId: m.id, serial: serialUnico(m), imei: ["PDA", "CELULAR"].includes(m.tipoNombre) ? imeiUnico() : null } });
      }
      revisadas.enCamino = (revisadas.enCamino ?? 0) + 1;
    }
  }

  console.log(`Datos de prueba: ${pedidos.length} solicitudes de compra (${revisadas.aprobadas} aprobadas, ${revisadas.recibidas} ya recibidas, ${revisadas.denegadas} denegadas) y ${viejos.length} de renovación`);
  // Aperturas recientes: tres tiendas abren en las últimas semanas; dos con su canal ya instalado y una sin él
  const recientes = tiendas.slice(-3);
  for (const [i, t] of recientes.entries()) {
    const apertura = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate()) - (5 + i * 9) * 86400000);
    await prisma.tienda.update({ where: { id: t.id }, data: { fechaApertura: apertura } });
    await prisma.servicioConectividad.updateMany({
      where: { tiendaId: t.id },
      data: i < 2
        ? { fechaSolicitud: sumarDias(apertura, -30), fechaInstalacion: sumarDias(apertura, -3 - i), finPermanencia: sumarDias(apertura, 362) }
        : { estado: "en_instalacion", fechaSolicitud: sumarDias(apertura, -20), fechaInstalacion: null, finPermanencia: null },
    });
  }

  // Backlog de la mesa de ayuda: reportes semanales con casos ficticios de 4 coordinadores y 12 asistentes.
  // Cada caso tiene su historia (registro, repuesto, solución); cada reporte muestra el estado a su fecha de corte.
  const asistentes = Array.from({ length: 12 }, (_, i) => ({ nombre: `Asistente ${String(i + 1).padStart(2, "0")}`, coordinador: `Coordinador ${"ABCD"[Math.floor(i / 3)]}` }));
  const medianoche = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate()));
  const historias = Array.from({ length: CASOS_BACKLOG }, (_, i) => {
    const registro = new Date(sumarDias(medianoche, -entero(1, 7 * CORTES_BACKLOG + 14)).getTime() + entero(7, 18) * 3600000);
    const horas = azar() < 0.2 ? null : entero(2, 120); // uno de cada cinco sigue abierto
    return {
      numero: `R-${900000 + i}`, a: asistentes[i % asistentes.length], registro, repuesto: azar() < 0.1,
      solucion: horas == null ? null : new Date(registro.getTime() + horas * 3600000), cancelado: azar() < 0.04,
    };
  });
  for (const corte of Array.from({ length: CORTES_BACKLOG }, (_, k) => sumarDias(medianoche, -1 - 7 * (CORTES_BACKLOG - 1 - k)))) {
    const fin = sumarDias(corte, 1);
    const visibles = historias.filter((h) => h.registro < fin);
    const c = await prisma.corteBacklog.create({ data: { fecha: corte, archivo: `reporte-casos-prueba-${corte.toISOString().slice(0, 10)}.xlsx`, usuarioId: admin.id } });
    await prisma.casoBacklog.createMany({
      data: visibles.map((h) => {
        const solucionado = h.solucion && h.solucion < fin;
        return {
          corteId: c.id, numero: h.numero, tipo: "Incidente", especialista: h.a.nombre, coordinador: h.a.coordinador, proveedor: "Mesa de ayuda",
          estado: h.cancelado ? "Cancelado" : solucionado ? "Solucionado" : h.repuesto ? "Pendiente por Repuesto" : "En Proceso",
          fechaRegistro: h.registro, fechaSolucion: solucionado ? h.solucion : null, cumpleSla: solucionado ? h.solucion - h.registro <= 72 * 3600000 : null,
        };
      }),
    });
  }
  console.log(`Datos de prueba: ${CORTES_BACKLOG} reportes de backlog con ${historias.length} casos de la mesa de ayuda`);
  console.log(`Datos de prueba: ${servicios} servicios de conectividad y ${casos} casos`);
  console.log(`Datos de prueba: ${tiendas.length} tiendas, ${modelosBD.length} modelos, ${activos} activos y ${movimientos} movimientos`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());