import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requiereSesion, requiereRol } from "../lib/auth.js";
import { regionalesPermitidas, filtroRegional } from "../lib/alcance.js";
import { validarFilas, MAX_FILAS } from "../lib/despachos.js";
import { texto, fechaMovimiento } from "../lib/destino.js";
import { notificar, usuariosDeRegional, gestoresNacionales } from "../lib/notificar.js";

const router = Router();
router.use(requiereSesion, requiereRol("gestor", "analista", "coordinador", "subgerencia", "colaboracion_ti"));

const ORIGENES = ["mayorista", "compra_directa"];

// Si el equipo es un celular pedido en una solicitud, para quién es (va en el movimiento de entrada)
const paraQuien = (sol) =>
  !sol ? "" : `, para ${sol.esCelularArea ? `el área ${sol.areaNombre}` : sol.usuarioCorreo} (ticket ${sol.ticket})`;

// Revisa que lleguen filas y un origen válido
function leerEntrada(req, res) {
  const { filas, origen } = req.body;
  if (!Array.isArray(filas) || filas.length === 0) {
    res.status(400).json({ error: "No hay filas para importar" });
    return null;
  }
  if (filas.length > MAX_FILAS) {
    res.status(400).json({ error: `Máximo ${MAX_FILAS} filas por importación` });
    return null;
  }
  if (!ORIGENES.includes(origen)) {
    res.status(400).json({ error: "Origen no válido: use mayorista o compra_directa" });
    return null;
  }
  return { filas, origen };
}

// POST /api/despachos/vista-previa  (revisa sin guardar)
router.post("/vista-previa", requiereRol("gestor"), async (req, res) => {
  const entrada = leerEntrada(req, res);
  if (!entrada) return;
  res.json(await validarFilas(entrada.filas, await regionalesPermitidas(req.usuario.sub)));
});

// POST /api/despachos/importar  (guarda solo si no hay errores)
router.post("/importar", requiereRol("gestor"), async (req, res) => {
  const entrada = leerEntrada(req, res);
  if (!entrada) return;
  const revision = await validarFilas(entrada.filas, await regionalesPermitidas(req.usuario.sub));
  if (revision.resumen.conErrores > 0) {
    return res.status(400).json({ error: "Hay filas con errores; corríjalas y vuelva a intentar", ...revision });
  }

  // Agrupa las filas por regional y guía: cada grupo es un despacho
  const grupos = new Map();
  for (const f of revision.filas) {
    const clave = `${f.regionalId}|${f.guia}`;
    if (!grupos.has(clave)) grupos.set(clave, []);
    grupos.get(clave).push(f);
  }

  const creados = await prisma.$transaction(async (tx) => {
    // Modelos nuevos: se crean una sola vez aunque aparezcan en varias filas
    const nuevos = new Map();
    for (const f of revision.filas.filter((f) => !f.modeloId)) {
      const clave = `${f.tipoId}|${f.modelo.toUpperCase()}`;
      if (!nuevos.has(clave)) {
        const m = await tx.modeloEquipo.create({ data: { tipoId: f.tipoId, modelo: f.modelo.toUpperCase() } });
        nuevos.set(clave, m.id);
      }
      f.modeloId = nuevos.get(clave);
    }

    const despachos = [];
    for (const filas of grupos.values()) {
      const [primera] = filas;
      despachos.push(await tx.despacho.create({
        data: {
          guia: primera.guia,
          fechaDespacho: new Date(primera.fecha),
          origen: entrada.origen,
          regionalId: primera.regionalId,
          sedeId: primera.sedeId,
          creadoPorId: req.usuario.sub,
          items: { create: filas.map((f) => ({ modeloId: f.modeloId, serial: f.serial })) },
        },
        include: { regional: { select: { abreviacion: true } }, _count: { select: { items: true } } },
      }));
    }
    return despachos;
  }, { timeout: 30000 }); // archivos grandes pueden tardar más de los 5 s por defecto

  // Aviso a analistas y coordinadores de cada regional
  for (const d of creados) {
    await notificar(await usuariosDeRegional(d.regionalId, ["analista", "coordinador"]), {
      titulo: `Despacho en camino a ${d.regional.abreviacion}`,
      mensaje: `Guía ${d.guia}: ${d._count.items} equipo(s). Confirme la recepción cuando lleguen.`,
      enlace: `/despachos/${d.id}`,
    });
  }

  res.status(201).json({ despachos: creados.length, equipos: revision.filas.length });
});

// Resumen de cuántos equipos hay en cada estado
function contar(items) {
  const c = { pendiente: 0, recibido: 0, danado: 0, faltante: 0 };
  for (const i of items) c[i.estado]++;
  return c;
}

// GET /api/despachos?pendientes=1
router.get("/", async (req, res) => {
  const soloPendientes = req.query.pendientes === "1";
  const despachos = await prisma.despacho.findMany({
    where: {
      ...(await filtroRegional(req.usuario.sub)),
      ...(soloPendientes && { items: { some: { estado: "pendiente" } } }),
    },
    include: {
      regional: { select: { abreviacion: true } },
      items: { select: { estado: true } },
    },
    orderBy: { fechaDespacho: "desc" },
    take: 100,
  });
  res.json(despachos.map(({ items, ...d }) => ({ ...d, conteo: contar(items) })));
});

// GET /api/despachos/:id
router.get("/:id", async (req, res) => {
  const despacho = await prisma.despacho.findFirst({
    where: { id: Number(req.params.id), ...(await filtroRegional(req.usuario.sub)) },
    include: {
      regional: { select: { abreviacion: true, nombre: true } },
      sede: { select: { nombre: true } },
      creadoPor: { select: { nombre: true } },
      items: {
        include: {
          modelo: { select: { modelo: true, descripcion: true, tipo: { select: { nombre: true } } } },
          recibidoPor: { select: { nombre: true } },
        },
        orderBy: { id: "asc" },
      },
    },
  });
  if (!despacho) return res.status(404).json({ error: "Despacho no encontrado" });
  res.json({ ...despacho, conteo: contar(despacho.items) });
});

// POST /api/despachos/items/:id/recepcion
// Si llegó y pasa la checklist, se crea el activo en el CEDI. Si no, queda dañado o faltante y se avisa.
router.post("/items/:id/recepcion", requiereRol("gestor", "analista", "coordinador"), async (req, res) => {
  const item = await prisma.despachoItem.findUnique({
    where: { id: Number(req.params.id) },
    include: {
      despacho: { include: { regional: { select: { abreviacion: true } } } },
      solicitudCelular: { select: { ticket: true, usuarioCorreo: true, esCelularArea: true, areaNombre: true } },
    },
  });
  const permitidas = await regionalesPermitidas(req.usuario.sub);
  if (!item || (permitidas !== null && !permitidas.includes(item.despacho.regionalId))) {
    return res.status(404).json({ error: "Equipo no encontrado" });
  }
  if (item.estado !== "pendiente") return res.status(400).json({ error: "Este equipo ya fue revisado" });

  const fecha = fechaMovimiento(req.body.fecha);
  if (!fecha || fecha < item.despacho.fechaDespacho) {
    return res.status(400).json({ error: "La fecha de recepción no es válida (no puede ser futura ni anterior al despacho)" });
  }

  const llego = req.body.llego === true;
  const checklist = {
    sinDanos: req.body.sinDanos === true,
    funciona: req.body.funciona === true,
    accesoriosCompletos: req.body.accesoriosCompletos === true,
  };
  const observaciones = texto(req.body.observaciones);
  const estado = !llego ? "faltante" : Object.values(checklist).every(Boolean) ? "recibido" : "danado";
  if (estado !== "recibido" && !observaciones) {
    return res.status(400).json({ error: "Describa en observaciones qué pasó con el equipo" });
  }

  const datosItem = {
    estado,
    ...(llego ? checklist : { sinDanos: null, funciona: null, accesoriosCompletos: null }),
    observaciones,
    recibidoPorId: req.usuario.sub,
    fechaRecepcion: fecha,
  };

  if (estado === "recibido") {
    try {
      await prisma.$transaction(async (tx) => {
        const activo = await tx.activo.create({
          data: {
            serial: item.serial,
            imei: item.imei, // celulares de Colaboración TI
            finGarantia: item.finGarantia,
            modeloId: item.modeloId,
            origen: item.despacho.origen,
            estado: "bodega",
            tipoUbicacion: "sede",
            sedeId: item.despacho.sedeId,
            regionalId: item.despacho.regionalId,
            movimientos: {
              create: {
                tipo: "entrada",
                fecha,
                sedeDestinoId: item.despacho.sedeId,
                regionalDestinoId: item.despacho.regionalId,
                observaciones: `Recibido del despacho con guía ${item.despacho.guia}${paraQuien(item.solicitudCelular)}`,
                usuarioId: req.usuario.sub,
              },
            },
          },
        });
        await tx.despachoItem.update({ where: { id: item.id }, data: { ...datosItem, activoId: activo.id } });
      });
    } catch (e) {
      if (e.code === "P2002") return res.status(409).json({ error: "Ya existe un activo con ese serial o IMEI" });
      throw e;
    }
    return res.json({ estado });
  }

  await prisma.despachoItem.update({ where: { id: item.id }, data: datosItem });

  // Dañado o faltante: aviso a los gestores y, si quien recibe es analista, también al coordinador
  const quien = await prisma.usuario.findUnique({ where: { id: req.usuario.sub }, select: { nombre: true, rol: true } });
  const destinatarios = await gestoresNacionales();
  if (quien.rol === "analista") {
    destinatarios.push(...(await usuariosDeRegional(item.despacho.regionalId, ["coordinador"])));
  }
  await notificar(destinatarios.filter((id) => id !== req.usuario.sub), {
    titulo: `Equipo ${estado === "danado" ? "dañado" : "faltante"} en ${item.despacho.regional.abreviacion}`,
    mensaje: `Serial ${item.serial}, guía ${item.despacho.guia}. Reportó ${quien.nombre}: ${observaciones}`,
    enlace: `/despachos/${item.despachoId}`,
  });
  res.json({ estado });
});

export default router;