// Datos FICTICIOS para probar ITOM (trabajo de grado).
// Se pueden ejecutar muchas veces: borra y vuelve a crear solo los datos de prueba.
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { corteDe } from "../src/lib/compras.js";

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

async function limpiar() {
  await prisma.corteBacklog.deleteMany({ where: { archivo: { startsWith: "reporte-casos-prueba" } } });
  await prisma.entregaSolicitud.deleteMany({ where: { solicitud: { observaciones: MARCA } } });
  await prisma.solicitud.deleteMany({ where: { observaciones: MARCA } });
  await prisma.movimiento.deleteMany({ where: { activo: { observaciones: MARCA } } });
  await prisma.activo.deleteMany({ where: { observaciones: MARCA } });
  await prisma.caso.deleteMany({ where: { tienda: { cliente: { startsWith: "99" } } } });
  await prisma.servicioConectividad.deleteMany({ where: { tienda: { cliente: { startsWith: "99" } } } });
  await prisma.tienda.deleteMany({ where: { cliente: { startsWith: "99" } } });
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

  // Dos tiendas ficticias por regional, en el primer centro de cada una
  const regionales = await prisma.regional.findMany({
    orderBy: { codigo: "asc" },
    include: { centros: { orderBy: { codigo: "asc" }, take: 1 }, sedes: { where: { tipo: "cedi" } } },
  });
  let n = 0;
  for (const r of regionales) {
    r.tiendas = [];
    for (let k = 1; k <= 2; k++) {
      n++;
      const centro = r.centros[0];
      r.tiendas.push(
        await prisma.tienda.create({
          data: {
            cliente: "99" + String(n).padStart(3, "0"),
            codigoTienda: centro.codigo + "9" + String(n).padStart(3, "0"),
            centroBeneficio: centro.codigo + "T9" + String(n).padStart(4, "0"),
            nombre: `Tienda Prueba ${r.abreviacion} ${k}`,
            puestosPos: entero(2, 4),
            fechaApertura: new Date(Date.UTC(entero(2012, 2024), entero(0, 11), entero(1, 28))),
            centroId: centro.id,
          },
        })
      );
    }
  }

  // 50 activos en distintos estados y ubicaciones
  const hoy = new Date();
  let activos = 0;
  let movimientos = 0;
  for (let i = 0; i < 50; i++) {
    const r = regionales[i % regionales.length];
    const cedi = r.sedes[0];
    const tienda = r.tiendas[i % 2];
    const persona = `Usuario Ficticio ${String(i + 1).padStart(2, "0")}`;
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
        serial: m.serial(),
        imei: ["PDA", "CELULAR"].includes(tipo) ? "35" + digitos(13) : null,
        activoFijo: ["COMBO MOUSE Y TECLADO"].includes(tipo) ? null : String(2080000 + i * 37),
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
  let servicios = 0;
  let casos = 0;
  for (const [i, t] of tiendas.entries()) {
    const instalado = sumarDias(hoy, -entero(200, 1500));
    const principal = await prisma.servicioConectividad.create({
      data: {
        operadorId: operadores[i % 2].id, idOperador: "SRV-" + digitos(8), tiendaId: t.id,
        tipoEnlace: "principal", estado: "activo", motivo: "apertura", contrato: "CT-" + digitos(4),
        fechaSolicitud: sumarDias(instalado, -entero(20, 45)), fechaInstalacion: instalado,
        finPermanencia: sumarDias(instalado, 365), observaciones: MARCA,
      },
    });
    servicios++;
    if (i % 2 === 0) {
      await prisma.servicioConectividad.create({
        data: {
          operadorId: operadores[2 + (i % 3)].id, idOperador: "SRV-" + digitos(8), tiendaId: t.id,
          tipoEnlace: i % 4 === 0 ? "satelital" : "respaldo", estado: "activo", motivo: "migracion",
          fechaInstalacion: sumarDias(instalado, entero(30, 150)), observaciones: MARCA,
        },
      });
      servicios++;
    }
    // Un caso cerrado por tienda y uno abierto cada tres tiendas
    const apertura = new Date(hoy.getTime() - entero(3, 25) * 86400000 - entero(0, 600) * 60000);
    await prisma.caso.create({
      data: {
        ticket: "CAS-" + String(1000 + i), tiendaId: t.id, servicioId: principal.id,
        tipoFalla: ["Sin servicio", "Intermitencia", "Lentitud"][i % 3], fechaApertura: apertura,
        fechaReporte: new Date(apertura.getTime() + 10 * 60000),
        fechaCierre: new Date(apertura.getTime() + entero(20, 150) * 60000),
        conmutacion: i % 2 === 0, estado: "cerrado", causaRaiz: ["Fibra cortada", "Falla eléctrica", "Equipo del operador"][i % 3],
        validadoTienda: true, creadoPorId: admin.id,
      },
    });
    casos++;
    if (i % 3 === 0) {
      const abierto = new Date(hoy.getTime() - entero(2, 40) * 3600000);
      await prisma.caso.create({
        data: {
          ticket: "CAS-" + String(2000 + i), tiendaId: t.id, servicioId: principal.id, tipoFalla: "Sin servicio",
          fechaApertura: abierto, fechaReporte: new Date(abierto.getTime() + 15 * 60000), conmutacion: i % 2 === 0,
          estado: "en_validacion_operador", ultimoAvance: "Operador revisa la última milla", fechaUltimoAvance: abierto,
          creadoPorId: admin.id,
        },
      });
      casos++;
    }
  }

  // Compras: solicitudes ficticias; las de renovación salen de equipos con más de 5 años o garantía vencida.
  const tipos = Object.fromEntries((await prisma.tipoEquipo.findMany()).map((t) => [t.nombre, t.id]));
  const viejos = await prisma.activo.findMany({
    where: { observaciones: MARCA, estado: "asignado", OR: [{ finGarantia: { lt: hoy } }, { fechaCompra: { lt: sumarDias(hoy, -5 * 365) } }] },
    include: { modelo: true }, take: 4, orderBy: { id: "asc" },
  });
  const pedidos = [
    ["ingreso", "COMPUTADOR PORTATIL", 1], ["ingreso", "DIADEMA", 1], ["deuda", "COMPUTADOR ESCRITORIO", 1],
    ["cambio_herramientas", "MONITOR PC", 2], ["encargo_ascenso", "COMPUTADOR PORTATIL", 1], ["hurto_perdida", "CELULAR", 1],
  ];
  const solicitudes = [];
  for (const [i, [motivo, tipo, cantidad]] of pedidos.entries()) {
    const r = regionales[i % regionales.length];
    solicitudes.push(await prisma.solicitud.create({
      data: {
        ticket: "REQ-" + String(3000 + i), regionalId: r.id, tipoEquipoId: tipos[tipo], cantidad, motivo,
        usuarioDestino: `usuario.ficticio${String(60 + i).padStart(2, "0")}@superm.example`, cargo: "Cargo de prueba",
        fecha: sumarDias(hoy, -entero(5, 40)), observaciones: MARCA, creadoPorId: admin.id,
      },
    }));
  }
  for (const [i, a] of viejos.entries()) {
    solicitudes.push(await prisma.solicitud.create({
      data: {
        ticket: "REQ-" + String(3100 + i), regionalId: a.regionalId, tiendaId: a.tiendaId, tipoEquipoId: a.modelo.tipoId, cantidad: 1,
        motivo: "renovacion_obsolescencia", usuarioDestino: a.responsable ?? null, activoActualId: a.id,
        diagnostico: "Equipo obsoleto, lentitud", fecha: sumarDias(hoy, -entero(5, 40)), observaciones: MARCA, creadoPorId: admin.id,
        estado: "aprobada", // la renovación va aparte de Compras: sin revisión
        ...(a.tiendaId || a.responsable ? {} : { usuarioDestino: "usuario.ficticio99@superm.example" }),
      },
    }));
  }
  // Revisión de la gestora por corte mensual (día 15): del corte ya cerrado hay aprobadas, una denegada
  // y otras por revisar; las del corte en curso siguen abiertas. La renovación no pasa por revisión.
  const { inicio } = corteDe();
  const revisadas = { aprobadas: 0, denegadas: 0 };
  for (const [i, x] of solicitudes.entries()) {
    const creadoEn = new Date(x.fecha.getTime() + 15 * 3600000);
    const data = { creadoEn };
    if (x.motivo !== "renovacion_obsolescencia" && creadoEn < inicio && i % 3 !== 2) {
      const denegar = revisadas.denegadas === 0;
      Object.assign(data, denegar
        ? { estado: "denegada", motivoDenegacion: "Faltan soportes en el ticket" }
        : { estado: "aprobada" }, { revisadaPorId: admin.id, revisadaEn: new Date(Math.min(Date.now(), corteDe(creadoEn).cierre.getTime() + 10 * 3600000)) });
      revisadas[denegar ? "denegadas" : "aprobadas"]++;
    }
    await prisma.solicitud.update({ where: { id: x.id }, data });
  }

  console.log(`Datos de prueba: ${pedidos.length} solicitudes de compra (${revisadas.aprobadas} aprobadas y ${revisadas.denegadas} denegada) y ${viejos.length} de renovación`);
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

  // Backlog de la mesa de ayuda: dos reportes semanales con casos ficticios de 2 coordinadores y 6 asistentes.
  // Cada caso tiene su historia (registro, repuesto, solución); cada reporte muestra el estado a su fecha de corte.
  const asistentes = Array.from({ length: 6 }, (_, i) => ({ nombre: `Asistente ${String(i + 1).padStart(2, "0")}`, coordinador: i < 3 ? "Coordinador A" : "Coordinador B" }));
  const medianoche = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate()));
  const historias = Array.from({ length: 90 }, (_, i) => {
    const registro = new Date(sumarDias(medianoche, -entero(1, 30)).getTime() + entero(7, 18) * 3600000);
    const horas = azar() < 0.2 ? null : entero(2, 120); // uno de cada cinco sigue abierto
    return {
      numero: `R-${900000 + i}`, a: asistentes[i % 6], registro, repuesto: azar() < 0.1,
      solucion: horas == null ? null : new Date(registro.getTime() + horas * 3600000), cancelado: azar() < 0.04,
    };
  });
  for (const corte of [sumarDias(medianoche, -8), sumarDias(medianoche, -1)]) {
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
  console.log(`Datos de prueba: 2 reportes de backlog con ${historias.length} casos de la mesa de ayuda`);
  console.log(`Datos de prueba: ${servicios} servicios de conectividad y ${casos} casos`);
  console.log(`Datos de prueba: ${regionales.length * 2} tiendas, ${modelosBD.length} modelos, ${activos} activos y ${movimientos} movimientos`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());