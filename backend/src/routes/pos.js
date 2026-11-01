import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requiereSesion, requiereRol } from "../lib/auth.js";
import { filtroRegional } from "../lib/alcance.js";
import { analizarCorte, diasEnFalla, MAX_FILAS_CORTE } from "../lib/pos.js";
import { informeSemanal, lunesDe, clave, coordinadoresPorRegional } from "../lib/informe.js";
import { datosCorreo, armarCorreo, saludoSugerido, destinatarios, enviarInforme } from "../lib/correoPos.js";

const router = Router();
router.use(requiereSesion, requiereRol("gestor", "analista", "coordinador", "subgerencia", "colaboracion_ti"));

const limpio = (v, max) => String(v ?? "").trim().slice(0, max);

// Revisa lo que llega del formulario de carga
function leerEntrada(req, res) {
  const { filas, fechaHora, archivo } = req.body;
  if (!Array.isArray(filas) || filas.length === 0) {
    res.status(400).json({ error: "El archivo no tiene filas" });
    return null;
  }
  if (filas.length > MAX_FILAS_CORTE) {
    res.status(400).json({ error: `Máximo ${MAX_FILAS_CORTE} filas por corte` });
    return null;
  }
  const fecha = new Date(fechaHora);
  if (!fechaHora || isNaN(fecha)) {
    res.status(400).json({ error: "Indique la fecha y hora del corte" });
    return null;
  }
  if (fecha > new Date()) {
    res.status(400).json({ error: "La fecha del corte no puede ser futura" });
    return null;
  }
  return { filas, fecha, archivo: limpio(archivo, 255) || "corte.xlsx" };
}

// Los cortes se cargan en orden: cada uno se compara con el anterior
async function validarOrden(fecha, db = prisma) {
  const ultimo = await db.cortePos.findFirst({ orderBy: { fechaHora: "desc" }, select: { fechaHora: true } });
  if (ultimo && fecha <= ultimo.fechaHora) {
    const cuando = ultimo.fechaHora.toLocaleString("es-CO", { dateStyle: "short", timeStyle: "short" });
    return `Ya hay un corte del ${cuando}; el nuevo debe ser posterior`;
  }
  return null;
}

// Lo que se muestra en la vista previa (sin los id internos)
const vistaPrevia = (a) => ({
  resumen: a.resumen,
  errores: a.errores,
  noEncontradas: a.noEncontradas,
  temporales: a.temporales.map((t) => `${t.codigoTienda} · ${t.nombre}`),
  nuevos: a.nuevos.map((p) => ({ tienda: `${p.tienda.codigoTienda} · ${p.tienda.nombre}`, pos: p.pos, estado: p.estado })),
  recuperados: a.recuperados.map((n) => ({ tienda: `${n.tienda.codigoTienda} · ${n.tienda.nombre}`, pos: n.pos })),
});

// POST /api/pos/cortes/vista-previa  { fechaHora, archivo, filas }  (revisa sin guardar)
router.post("/cortes/vista-previa", requiereRol("gestor"), async (req, res) => {
  const e = leerEntrada(req, res);
  if (!e) return;
  const fuera = await validarOrden(e.fecha);
  if (fuera) return res.status(400).json({ error: fuera });
  res.json(vistaPrevia(await analizarCorte(e.filas)));
});

// POST /api/pos/cortes  { fechaHora, archivo, filas }  (guarda el corte)
router.post("/cortes", requiereRol("gestor"), async (req, res) => {
  const e = leerEntrada(req, res);
  if (!e) return;

  try {
    const resultado = await prisma.$transaction(async (tx) => {
      const fuera = await validarOrden(e.fecha, tx);
      if (fuera) throw { status: 400, error: fuera };
      // Se vuelve a analizar dentro de la transacción, por si algo cambió desde la vista previa
      const a = await analizarCorte(e.filas, tx);
      if (a.resumen.conErrores > 0) throw { status: 400, error: "Hay filas con errores; corrija el archivo", ...vistaPrevia(a) };

      const corte = await tx.cortePos.create({
        data: { fechaHora: e.fecha, archivo: e.archivo, usuarioId: req.usuario.sub },
      });

      // Nuevos: se crea la novedad
      const creadas = await tx.novedadPos.createManyAndReturn({
        data: a.nuevos.map((p) => ({
          tiendaId: p.tiendaId, pos: p.pos, estadoMonitoreo: p.estado,
          host: p.host, formato: p.formato, numero: p.numero,
          primerCorteId: corte.id, ultimoCorteId: corte.id,
        })),
        select: { id: true },
      });

      // Persistentes: siguen abiertas; se actualiza el último corte y el estado (Defective u Offline)
      for (const estado of ["Defective", "Offline"]) {
        const ids = a.persistentes.filter((p) => p.estado === estado).map((p) => p.novedadId);
        if (ids.length) {
          await tx.novedadPos.updateMany({ where: { id: { in: ids } }, data: { ultimoCorteId: corte.id, estadoMonitoreo: estado } });
        }
      }

      // Si cambió el Host, Format o Number de un POS que sigue en falla, se actualiza
      for (const p of a.persistentes.filter((x) => x.datosCambiaron)) {
        await tx.novedadPos.update({ where: { id: p.novedadId }, data: { host: p.host, formato: p.formato, numero: p.numero } });
      }

      // Recuperados: ya no aparecen en el reporte, se cierran
      const idsRecuperados = a.recuperados.map((n) => n.id);
      if (idsRecuperados.length) {
        await tx.novedadPos.updateMany({ where: { id: { in: idsRecuperados } }, data: { abierta: false, recuperadaCorteId: corte.id } });
      }

      await tx.detalleCorte.createMany({
        data: [
          ...creadas.map((n) => ({ corteId: corte.id, novedadId: n.id, clasificacion: "nuevo" })),
          ...a.persistentes.map((p) => ({ corteId: corte.id, novedadId: p.novedadId, clasificacion: "persistente" })),
          ...idsRecuperados.map((id) => ({ corteId: corte.id, novedadId: id, clasificacion: "recuperado" })),
        ],
      });
      return { corteId: corte.id, resumen: a.resumen };
    }, { timeout: 30000 });
    res.status(201).json(resultado);
  } catch (err) {
    if (err.status) {
      const { status, ...cuerpo } = err;
      return res.status(status).json(cuerpo);
    }
    if (err.code === "P2002") return res.status(409).json({ error: "Ya existe un corte con esa fecha y hora" });
    throw err;
  }
});

// GET /api/pos/cortes  (los últimos 20, con sus totales)
router.get("/cortes", async (req, res) => {
  const cortes = await prisma.cortePos.findMany({
    orderBy: { fechaHora: "desc" },
    take: 20,
    select: { id: true, fechaHora: true, archivo: true, usuario: { select: { nombre: true } } },
  });
  const conteos = await prisma.detalleCorte.groupBy({
    by: ["corteId", "clasificacion"],
    where: { corteId: { in: cortes.map((c) => c.id) } },
    _count: { _all: true },
  });
  res.json(cortes.map((c) => {
    const total = (clase) => conteos.find((x) => x.corteId === c.id && x.clasificacion === clase)?._count._all ?? 0;
    const nuevos = total("nuevo");
    const persistentes = total("persistente");
    return { ...c, nuevos, persistentes, recuperados: total("recuperado"), enFalla: nuevos + persistentes };
  }));
});

// GET /api/pos/novedades?estado=abiertas|recuperadas&q=texto
router.get("/novedades", async (req, res) => {
  const abiertas = req.query.estado !== "recuperadas";
  const q = limpio(req.query.q, 60);
  const novedades = await prisma.novedadPos.findMany({
    where: {
      abierta: abiertas,
      tienda: {
        centro: await filtroRegional(req.usuario.sub),
        ...(q && { OR: [{ codigoTienda: { contains: q, mode: "insensitive" } }, { nombre: { contains: q, mode: "insensitive" } }] }),
      },
      ...(!abiertas && { corteRecuperado: { fechaHora: { gte: new Date(Date.now() - 30 * 86400000) } } }),
    },
    include: {
      tienda: { select: { codigoTienda: true, nombre: true, estado: true, centro: { select: { regionalId: true, regional: { select: { abreviacion: true } } } } } },
      primerCorte: { select: { fechaHora: true } },
      ultimoCorte: { select: { fechaHora: true } },
      corteRecuperado: { select: { fechaHora: true } },
      editadoPor: { select: { nombre: true } },
    },
    orderBy: [{ primerCorte: { fechaHora: "asc" } }],
    take: 500,
  });

  // Coordinador según la regional de la tienda (RF08)
  const coordinadorDe = await coordinadoresPorRegional([...new Set(novedades.map((n) => n.tienda.centro.regionalId))]);

  res.json(novedades.map((n) => ({
    id: n.id,
    tienda: `${n.tienda.codigoTienda} · ${n.tienda.nombre}`,
    regional: n.tienda.centro.regional.abreviacion,
    tiendaTemporal: n.tienda.estado === "CT", // alerta: en BCT figura cerrada temporalmente
    coordinador: coordinadorDe(n.tienda.centro.regionalId),
    pos: n.pos,
    estadoMonitoreo: n.estadoMonitoreo,
    abierta: n.abierta,
    desde: n.primerCorte.fechaHora,
    recuperadaEn: n.corteRecuperado?.fechaHora ?? null,
    dias: diasEnFalla(n),
    causa: n.causa, ticket: n.ticket, responsable: n.responsable, observaciones: n.observaciones,
    editadoPor: n.editadoPor?.nombre ?? null, editadoEn: n.editadoEn,
  })));
});

// PATCH /api/pos/novedades/:id  { causa, ticket, responsable, observaciones }  (CU10)
router.patch("/novedades/:id", requiereRol("gestor", "analista", "coordinador"), async (req, res) => {
  const id = Number(req.params.id);
  const novedad = await prisma.novedadPos.findFirst({
    where: { id, tienda: { centro: await filtroRegional(req.usuario.sub) } },
    select: { id: true },
  });
  if (!novedad) return res.status(404).json({ error: "Novedad no encontrada" });

  const datos = {
    causa: limpio(req.body.causa, 120),
    ticket: limpio(req.body.ticket, 20).toUpperCase(),
    responsable: limpio(req.body.responsable, 120),
    observaciones: limpio(req.body.observaciones, 300),
  };
  if (!datos.causa) return res.status(400).json({ error: "Escriba la causa de la falla" });
  if (!datos.ticket) return res.status(400).json({ error: "El ticket es obligatorio (RN03). Si no aplica, escriba N/A" });

  await prisma.novedadPos.update({
    where: { id },
    data: { ...datos, responsable: datos.responsable || null, observaciones: datos.observaciones || null, editadoPorId: req.usuario.sub, editadoEn: new Date() },
  });
  res.json({ mensaje: "Novedad actualizada" });
});

// GET /api/pos/informe-semanal?semana=AAAA-MM-DD  (CU12, RF17; cualquier día de la semana sirve)
router.get("/informe-semanal", requiereRol("gestor", "subgerencia"), async (req, res) => {
  const lunes = lunesDe(req.query.semana);
  if (!lunes) return res.status(400).json({ error: "Elija una fecha de la semana" });
  if (lunes > new Date()) return res.status(400).json({ error: "La semana todavía no ha empezado" });
  res.json(await informeSemanal(lunes, req.usuario.sub));
});

// GET /api/pos/informe-semanal/ultima  (la semana del último corte, para abrir el informe ahí)
router.get("/informe-semanal/ultima", requiereRol("gestor", "subgerencia"), async (req, res) => {
  const ultimo = await prisma.cortePos.findFirst({ orderBy: { fechaHora: "desc" }, select: { fechaHora: true } });
  res.json({ semana: ultimo ? clave(ultimo.fechaHora) : clave(new Date()) });
});

// GET /api/pos/correo/:corteId  (vista previa del informe diario del corte, mañana o tarde)
router.get("/correo/:corteId", requiereRol("gestor"), async (req, res) => {
  const corteId = Number(req.params.corteId);
  const datos = await datosCorreo(corteId);
  if (!datos) return res.status(404).json({ error: "Corte no encontrado" });
  const para = await destinatarios();
  const cuantos = (rol) => para.filter((u) => u.rol === rol).length;
  const envio = await prisma.envioInformePos.findUnique({
    where: { corteId },
    select: { enviadoEn: true, destinatarios: true, saludo: true, enviadoPor: { select: { nombre: true } } },
  });
  res.json({
    ...datos,
    ...armarCorreo(datos),
    saludo: saludoSugerido(datos),
    destinatarios: { total: para.length, analistas: cuantos("analista"), coordinadores: cuantos("coordinador"), subgerencia: cuantos("subgerencia") },
    envio,
  });
});

// POST /api/pos/correo/:corteId/enviar  { saludo, imagen }  (envía el informe a analistas, coordinadores y subgerencia)
router.post("/correo/:corteId/enviar", requiereRol("gestor"), async (req, res) => {
  try {
    const r = await enviarInforme({ corteId: Number(req.params.corteId), saludo: req.body.saludo, imagen: req.body.imagen, usuarioId: req.usuario.sub });
    res.json({ mensaje: `Informe enviado a ${r.destinatarios} persona(s)` });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.error });
    throw err;
  }
});

// POST /api/pos/tiendas-bct  { filas: [{ fila, codigo, estado, puestos }] }
// Actualiza el estado y los puestos POS de las tiendas con la descarga semanal de BCT
const ESTADOS_TIENDA = ["AC", "CT", "CE"];
router.post("/tiendas-bct", requiereRol("gestor"), async (req, res) => {
  const { filas } = req.body;
  if (!Array.isArray(filas) || filas.length === 0) return res.status(400).json({ error: "El archivo no tiene filas" });
  if (filas.length > 10000) return res.status(400).json({ error: "Máximo 10000 filas" });

  const errores = [];
  const leidas = new Map();
  for (const f of filas) {
    const codigo = limpio(f.codigo, 8).toUpperCase();
    if (!codigo) continue; // filas sin código de tienda (por ejemplo, CEDI): se ignoran
    const estado = limpio(f.estado, 2).toUpperCase();
    const textoPuestos = limpio(f.puestos, 3);
    const puestos = textoPuestos === "" ? null : Number(textoPuestos);
    if (estado && !ESTADOS_TIENDA.includes(estado)) { errores.push({ fila: f.fila, motivo: `Estado desconocido: ${estado}` }); continue; }
    if (puestos !== null && (!Number.isInteger(puestos) || puestos < 0 || puestos > 50)) { errores.push({ fila: f.fila, motivo: "PUESTOS_POS no es un número válido" }); continue; }
    leidas.set(codigo, { estado: estado || null, puestos });
  }

  const tiendas = await prisma.tienda.findMany({
    where: { codigoTienda: { in: [...leidas.keys()] } },
    select: { id: true, codigoTienda: true, estado: true, puestosPos: true },
  });
  const cambios = [];
  for (const t of tiendas) {
    const l = leidas.get(t.codigoTienda);
    const data = {};
    if (l.estado && l.estado !== t.estado) data.estado = l.estado;
    if (l.puestos !== t.puestosPos) data.puestosPos = l.puestos;
    if (Object.keys(data).length) cambios.push({ id: t.id, data });
  }
  await prisma.$transaction(cambios.map((c) => prisma.tienda.update({ where: { id: c.id }, data: c.data })));

  const encontradas = new Set(tiendas.map((t) => t.codigoTienda));
  const sinPuestos = await prisma.tienda.count({ where: { estado: { in: ["AC", "CT"] }, puestosPos: null } });
  res.json({
    leidas: leidas.size,
    actualizadas: cambios.length,
    sinCambios: tiendas.length - cambios.length,
    noEstanEnItom: leidas.size - tiendas.length, // tiendas del archivo que ITOM no tiene
    ejemplosNoEstan: [...leidas.keys()].filter((c) => !encontradas.has(c)).slice(0, 10),
    errores: errores.slice(0, 50),
    tiendasActivasSinPuestos: sinPuestos,
  });
});

export default router;