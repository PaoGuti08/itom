import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requiereSesion, requiereRol } from "../lib/auth.js";
import {
  limpiarFilasSap, compararSap, limpiarFilasBct, compararBct, textoCoordenadas, enlaceMaps, MAX_FILAS_MAESTRO,
} from "../lib/tiendas.js";

// Maestro de tiendas: lo usan POS, Conectividad y el resto de ITOM.
// Solo el gestor lo carga.
const router = Router();
router.use(requiereSesion, requiereRol("gestor"));

const limpio = (v, max) => String(v ?? "").trim().slice(0, max);
const hoyColombia = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
const LISTA = 1000; // cuántas filas se devuelven de cada lista

// Revisa lo que llega del formulario de carga
function leerEntrada(req, res) {
  const { filas, archivo } = req.body;
  if (!Array.isArray(filas) || filas.length === 0) {
    res.status(400).json({ error: "El archivo no tiene filas" });
    return null;
  }
  if (filas.length > MAX_FILAS_MAESTRO) {
    res.status(400).json({ error: `Máximo ${MAX_FILAS_MAESTRO} filas` });
    return null;
  }
  return { filas, archivo: limpio(archivo, 120) || "sin nombre" };
}

// Lo que ya se le preguntó al gestor de un campo (direccion o coordenadas), por tienda:
// la propuesta pendiente y las que decidió no usar
async function yaPreguntadas(campo) {
  const filas = await prisma.ubicacionPorConfirmar.findMany({
    where: { campo, estado: { in: ["pendiente", "rechazada"] } },
    select: { tiendaId: true, propuesta: true, estado: true },
  });
  const mapa = new Map();
  for (const p of filas) {
    if (!mapa.has(p.tiendaId)) mapa.set(p.tiendaId, { pendiente: null, rechazadas: [] });
    const d = mapa.get(p.tiendaId);
    if (p.estado === "pendiente") d.pendiente = p.propuesta;
    else d.rechazadas.push(p.propuesta);
  }
  return mapa;
}

// Guarda lo que quedó por confirmar (reemplaza la pregunta anterior de esa tienda y campo) y avisa a los gestores
async function guardarPorConfirmar(tx, campo, cargaId, lista) {
  if (!lista.length) return;
  await tx.ubicacionPorConfirmar.updateMany({
    where: { campo, estado: "pendiente", tiendaId: { in: lista.map((p) => p.tiendaId) } },
    data: { estado: "reemplazada" },
  });
  await tx.ubicacionPorConfirmar.createMany({
    data: lista.map((p) => ({ tiendaId: p.tiendaId, cargaId, campo, anterior: limpio(p.anterior, 120), propuesta: limpio(p.propuesta, 120) })),
  });
  const gestores = await tx.usuario.findMany({ where: { rol: "gestor", activo: true, inactivoDefinitivoEn: null }, select: { id: true } });
  const n = lista.length;
  const mensaje = campo === "direccion"
    ? `TiendasSAP trajo ${n} dirección(es) distinta(s) a la de ITOM. No se usan hasta que las confirmes.`
    : `BCT trajo ${n} ubicación(es) en el mapa distinta(s) a la de ITOM. No se usan hasta que las confirmes.`;
  await tx.notificacion.createMany({
    data: gestores.map((g) => ({ usuarioId: g.id, titulo: "Ubicaciones por confirmar", mensaje, enlace: "/tiendas" })),
  });
}

// GET /api/tiendas/resumen
// Última carga de cada tipo, cuántas tiendas hay por estado, las direcciones por confirmar y los últimos cambios
router.get("/resumen", async (req, res) => {
  const ultima = (tipo) => prisma.cargaMaestro.findFirst({
    where: { tipo },
    orderBy: { cargadaEn: "desc" },
    select: { archivo: true, cargadaEn: true, resumen: true, autor: { select: { nombre: true } } },
  });
  const abiertas = { estado: { in: ["AC", "CT"] } };
  const [sap, bct, porEstado, sinPuestos, sinCoordenadas, pendientes, cambios] = await Promise.all([
    ultima("sap"),
    ultima("bct"),
    prisma.tienda.groupBy({ by: ["estado"], _count: { _all: true } }),
    prisma.tienda.count({ where: { ...abiertas, puestosPos: null } }),
    prisma.tienda.count({ where: { ...abiertas, OR: [{ latitud: null }, { longitud: null }] } }),
    prisma.ubicacionPorConfirmar.findMany({
      where: { estado: "pendiente" },
      orderBy: { detectadaEn: "asc" },
      take: 200,
      select: {
        id: true, campo: true, propuesta: true, detectadaEn: true,
        tienda: { select: { codigoTienda: true, nombre: true, direccion: true, latitud: true, longitud: true } },
      },
    }),
    prisma.cambioTienda.findMany({
      orderBy: { fecha: "desc" },
      take: 30,
      select: {
        id: true, campo: true, anterior: true, nuevo: true, fecha: true,
        tienda: { select: { codigoTienda: true, nombre: true } },
        carga: { select: { tipo: true } },
        autor: { select: { nombre: true } },
      },
    }),
  ]);
  const estados = Object.fromEntries(porEstado.map((e) => [e.estado, e._count._all]));
  res.json({
    ultimaSap: sap,
    ultimaBct: bct,
    tiendas: { AC: estados.AC ?? 0, CT: estados.CT ?? 0, CE: estados.CE ?? 0 },
    activasSinPuestos: sinPuestos,
    activasSinCoordenadas: sinCoordenadas,
    porConfirmar: pendientes.map((p) => {
      const t = p.tienda;
      const conCoordenadas = t.latitud != null && t.longitud != null;
      const esPunto = p.campo === "coordenadas";
      const [lat, lng] = esPunto ? p.propuesta.split(",") : [];
      return {
        id: p.id,
        campo: p.campo,
        codigo: t.codigoTienda,
        tienda: t.nombre,
        actual: esPunto ? (conCoordenadas ? textoCoordenadas(t.latitud, t.longitud) : "") : t.direccion,
        propuesta: p.propuesta,
        // Enlaces de Google Maps para comparar los dos puntos
        mapaActual: esPunto && conCoordenadas ? enlaceMaps(t.latitud, t.longitud) : null,
        mapaPropuesta: esPunto ? enlaceMaps(lat, lng) : null,
        detectadaEn: p.detectadaEn,
      };
    }),
    cambios: cambios.map((c) => ({
      id: c.id,
      fecha: c.fecha,
      codigo: c.tienda.codigoTienda,
      tienda: c.tienda.nombre,
      campo: c.campo,
      anterior: c.anterior,
      nuevo: c.nuevo,
      origen: c.carga ? (c.carga.tipo === "sap" ? "TiendasSAP" : "BCT") : `Confirmó ${c.autor?.nombre ?? "el gestor"}`,
    })),
  });
});

// POST /api/tiendas/sap  { archivo, filas: [{ fila, codigo, cliente, estado, apertura, nombre, direccion, gerente, jefeZona }] }
// Descarga diaria de TiendasSAP: estado, nombre, dirección, apertura, gerente de ventas, jefe de zona y traslados
router.post("/sap", async (req, res) => {
  const entrada = leerEntrada(req, res);
  if (!entrada) return;

  const { limpias, errores: erroresFilas } = limpiarFilasSap(entrada.filas);
  if (limpias.length === 0) return res.status(400).json({ error: "Ninguna fila tiene COD_TIENDA y CLIENTE válidos", errores: erroresFilas.slice(0, LISTA) });

  const [tiendas, centros, direcciones] = await Promise.all([
    prisma.tienda.findMany({
      select: {
        id: true, cliente: true, codigoTienda: true, nombre: true, estado: true, direccion: true,
        fechaApertura: true, fechaCierre: true, gerenteVentas: true, jefeZona: true, centroId: true,
      },
    }),
    prisma.centro.findMany({ select: { id: true, codigo: true, regional: { select: { abreviacion: true } } } }),
    yaPreguntadas("direccion"),
  ]);
  const mapaCentros = new Map(centros.map((c) => [c.codigo, { id: c.id, regional: c.regional.abreviacion }]));
  const hoy = hoyColombia();
  const r = compararSap(limpias, tiendas, mapaCentros, hoy, direcciones);
  const errores = [...erroresFilas, ...r.errores];

  const trasladadas = r.actualizar.filter((a) => a.traslado);
  const conCambio = (campo) => r.actualizar.filter((a) => a.cambios.some((c) => c.campo === campo));
  const resumen = {
    leidas: limpias.length,
    actualizadas: r.actualizar.length,
    sinCambios: r.sinCambios,
    nuevas: r.nuevas.length,
    nuevasCerradas: r.nuevas.filter((n) => n.estado === "CE").length,
    cerradasSinCentro: r.cerradasSinCentro.length,
    trasladadas: trasladadas.length,
    cambiosEstado: conCambio("estado").length,
    direccionesPorConfirmar: r.porConfirmar.length,
    cambiosGerente: conCambio("gerente de ventas").length + conCambio("jefe de zona").length,
    faltan: r.faltan.length,
    errores: errores.length,
  };

  // Todo o nada: si algo falla, no queda la carga a medias
  await prisma.$transaction(async (tx) => {
    const carga = await tx.cargaMaestro.create({
      data: { tipo: "sap", archivo: entrada.archivo, resumen, autorId: req.usuario.sub },
    });
    for (const n of r.nuevas) {
      const { regional, ...datos } = n;
      await tx.tienda.create({ data: datos });
    }
    const historial = [];
    for (const a of r.actualizar) {
      await tx.tienda.update({ where: { id: a.id }, data: a.data });
      if (a.traslado) await tx.trasladoTienda.create({ data: { tiendaId: a.id, ...a.traslado } });
      for (const c of a.cambios) {
        historial.push({ tiendaId: a.id, cargaId: carga.id, campo: c.campo, anterior: limpio(c.anterior, 150), nuevo: limpio(c.nuevo, 150) });
      }
    }
    if (historial.length) await tx.cambioTienda.createMany({ data: historial });

    // Direcciones distintas: no se usan, quedan por confirmar
    await guardarPorConfirmar(tx, "direccion", carga.id, r.porConfirmar);
  }, { timeout: 120000 });

  const cambiosDe = (campo) => conCambio(campo).slice(0, LISTA).map((a) => {
    const c = a.cambios.find((x) => x.campo === campo);
    return { codigo: a.codigo, nombre: a.nombre, anterior: c.anterior, nuevo: c.nuevo };
  });
  res.json({
    ...resumen,
    listas: {
      nuevas: r.nuevas.slice(0, LISTA).map((n) => ({ codigo: n.codigoTienda, nombre: n.nombre, regional: n.regional, estado: n.estado })),
      trasladadas: cambiosDe("traslado"),
      cambiosEstado: cambiosDe("estado"),
      porConfirmar: r.porConfirmar.slice(0, LISTA).map((p) => ({ codigo: p.codigo, nombre: p.nombre, anterior: p.anterior, nuevo: p.propuesta })),
      faltan: r.faltan.slice(0, LISTA).map((t) => ({ codigo: t.codigoTienda, nombre: t.nombre, estado: t.estado })),
      omitidas: r.cerradasSinCentro.slice(0, LISTA),
      errores: errores.slice(0, LISTA),
    },
  });
});

// POST /api/tiendas/ubicaciones/:id  { usar: "nueva" | "actual" }
// El gestor decide: usar la dirección de SAP (o las coordenadas de BCT) o mantener la de ITOM.
// Si mantiene la de ITOM, esa propuesta no se vuelve a preguntar.
router.post("/ubicaciones/:id", async (req, res) => {
  const id = Number(req.params.id);
  const { usar } = req.body;
  if (!Number.isInteger(id) || !["nueva", "actual"].includes(usar)) return res.status(400).json({ error: "Datos no válidos" });

  const p = await prisma.ubicacionPorConfirmar.findUnique({
    where: { id },
    include: { tienda: { select: { codigoTienda: true, direccion: true, latitud: true, longitud: true } } },
  });
  if (!p || p.estado !== "pendiente") return res.status(404).json({ error: "Esa ubicación ya no está por confirmar" });

  const t = p.tienda;
  const esPunto = p.campo === "coordenadas";
  const queEs = esPunto ? "la ubicación en el mapa" : "la dirección";
  const resuelta = { resueltaPorId: req.usuario.sub, resueltaEn: new Date() };
  if (usar === "nueva") {
    const [lat, lng] = p.propuesta.split(",").map(Number);
    const data = esPunto ? { latitud: lat, longitud: lng } : { direccion: p.propuesta };
    const anterior = esPunto ? (t.latitud != null ? textoCoordenadas(t.latitud, t.longitud) : "") : t.direccion;
    await prisma.$transaction([
      prisma.tienda.update({ where: { id: p.tiendaId }, data }),
      prisma.cambioTienda.create({
        data: { tiendaId: p.tiendaId, autorId: req.usuario.sub, campo: esPunto ? "coordenadas" : "dirección", anterior: limpio(anterior, 150), nuevo: p.propuesta },
      }),
      prisma.ubicacionPorConfirmar.update({ where: { id }, data: { estado: "aceptada", ...resuelta } }),
    ]);
    return res.json({ mensaje: `${t.codigoTienda}: ahora usa ${queEs} de ${esPunto ? "BCT" : "SAP"}.` });
  }
  await prisma.ubicacionPorConfirmar.update({ where: { id }, data: { estado: "rechazada", ...resuelta } });
  res.json({ mensaje: `${t.codigoTienda}: se mantiene ${queEs} de ITOM. Esa propuesta no se volverá a preguntar.` });
});

// POST /api/tiendas/bct  { archivo, filas: [{ fila, codigo, puestos, departamento, municipio, barrio, latitud, longitud }] }
// Descarga semanal de BCT: puestos POS y ubicación. El estado y la dirección los trae TiendasSAP, que es diaria.
router.post("/bct", async (req, res) => {
  const entrada = leerEntrada(req, res);
  if (!entrada) return;

  const { leidas, errores, revisar } = limpiarFilasBct(entrada.filas);
  if (leidas.size === 0) return res.status(400).json({ error: "Ninguna fila tiene COD_TIENDA", errores: errores.slice(0, LISTA) });

  const [tiendas, preguntadas] = await Promise.all([
    prisma.tienda.findMany({
      where: { codigoTienda: { in: [...leidas.keys()] } },
      select: {
        id: true, codigoTienda: true, nombre: true, puestosPos: true,
        departamento: true, municipio: true, barrio: true, latitud: true, longitud: true,
      },
    }),
    yaPreguntadas("coordenadas"),
  ]);
  const r = compararBct(leidas, tiendas, preguntadas);
  const conDato = (campo) => r.actualizar.filter((a) => campo in a.data).length;
  const resumen = {
    leidas: leidas.size,
    actualizadas: r.actualizar.length,
    sinCambios: r.sinCambios,
    puestos: conDato("puestosPos"),
    ubicacion: r.actualizar.filter((a) => ["departamento", "municipio", "barrio", "latitud"].some((c) => c in a.data)).length,
    coordenadasPorConfirmar: r.porConfirmar.length,
    coordenadasParaRevisar: revisar.length,
    noEstanEnItom: r.noEstan.length,
    errores: errores.length,
  };

  await prisma.$transaction(async (tx) => {
    const carga = await tx.cargaMaestro.create({
      data: { tipo: "bct", archivo: entrada.archivo, resumen, autorId: req.usuario.sub },
    });
    const historial = [];
    for (const a of r.actualizar) {
      await tx.tienda.update({ where: { id: a.id }, data: a.data });
      for (const c of a.cambios) {
        historial.push({ tiendaId: a.id, cargaId: carga.id, campo: c.campo, anterior: limpio(c.anterior, 150), nuevo: limpio(c.nuevo, 150) });
      }
    }
    if (historial.length) await tx.cambioTienda.createMany({ data: historial });
    await guardarPorConfirmar(tx, "coordenadas", carga.id, r.porConfirmar);
  }, { timeout: 120000 });

  const abiertas = { estado: { in: ["AC", "CT"] } };
  const [sinPuestos, sinCoordenadas] = await Promise.all([
    prisma.tienda.count({ where: { ...abiertas, puestosPos: null } }),
    prisma.tienda.count({ where: { ...abiertas, OR: [{ latitud: null }, { longitud: null }] } }),
  ]);
  res.json({
    ...resumen,
    tiendasActivasSinPuestos: sinPuestos,
    tiendasActivasSinCoordenadas: sinCoordenadas,
    listas: {
      porConfirmar: r.porConfirmar.slice(0, LISTA).map((p) => ({ codigo: p.codigo, nombre: p.nombre, anterior: p.anterior, nuevo: p.propuesta })),
      revisar: revisar.slice(0, LISTA),
      noEstan: r.noEstan.slice(0, LISTA),
      errores: errores.slice(0, LISTA),
    },
  });
});

export default router;