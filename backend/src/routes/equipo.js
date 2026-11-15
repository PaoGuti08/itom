import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requiereSesion } from "../lib/auth.js";
import { generarTemporal, cifrar, vencimientoTemporal } from "../lib/password.js";
import { CARGOS, tipoTemporal, sinEncargo, fechasDelCargo } from "../lib/cargos.js";

// Mi equipo: administración delegada de usuarios.
// Subgerencia administra coordinadores y analistas de su zona; el coordinador, analistas de sus regionales;
// los gestores, subgerentes, coordinadores y analistas (con aprendices) de todo el país;
// el administrador, a todos (menos invitados, que tienen su pantalla): subgerentes por zona,
// coordinadores y analistas por regional, gestores y colaboración TI nacionales.
const router = Router();
router.use(requiereSesion, (req, res, next) =>
  ["gestor", "subgerencia", "coordinador"].includes(req.usuario.rol) || req.usuario.esAdmin
    ? next()
    : res.status(403).json({ error: "No tienes permiso para administrar usuarios" })
);

const CORREO_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const limpio = (v, max) => String(v ?? "").trim().slice(0, max);
const ROLES_A_CARGO = { gestor: ["subgerencia", "coordinador", "analista"], subgerencia: ["coordinador", "analista"], coordinador: ["analista"] };
const ROLES_ADMIN = ["subgerencia", "coordinador", "analista", "gestor", "colaboracion_ti"];
// Dónde trabaja cada rol: en una zona, en una o varias regionales, o en todo el país
const UBICACION = { subgerencia: "zona", coordinador: "regionales", analista: "regionales", gestor: "nacional", colaboracion_ti: "nacional" };

// Qué puede administrar quien hace la petición: roles y regionales.
// Se consulta en la base (no en el token) para que un cambio de zona o regionales aplique de inmediato.
async function miAlcance(req) {
  const yo = await prisma.usuario.findUnique({
    where: { id: req.usuario.sub },
    select: { id: true, rol: true, esAdmin: true, zonaId: true, regionales: { select: { regional: { select: { id: true, abreviacion: true } } } } },
  });
  let regionales = [];
  let zonas = [];
  let roles = ROLES_A_CARGO[yo?.rol] ?? [];
  // El administrador y los gestores ven todo el país
  const pais = Boolean(yo?.esAdmin || yo?.rol === "gestor");
  if (pais) {
    if (yo.esAdmin) roles = ROLES_ADMIN;
    regionales = await prisma.regional.findMany({ select: { id: true, abreviacion: true } });
    zonas = await prisma.zona.findMany({ select: { id: true, nombre: true }, orderBy: { nombre: "asc" } });
  } else if (yo?.rol === "subgerencia" && yo.zonaId) {
    regionales = await prisma.regional.findMany({ where: { zonaId: yo.zonaId }, select: { id: true, abreviacion: true } });
  } else if (yo?.rol === "coordinador") {
    regionales = yo.regionales.map((r) => r.regional);
  }
  regionales.sort((a, b) => a.abreviacion.localeCompare(b.abreviacion));
  // El período de prueba de un encargo lo aprueban la subgerencia, los gestores y el administrador, no el coordinador
  const apruebaEncargos = pais || yo?.rol === "subgerencia";
  return { yoId: yo?.id, pais, roles, regionales, zonas, ids: new Set(regionales.map((r) => r.id)), apruebaEncargos };
}

const campos = {
  id: true, nombre: true, correo: true, cargo: true, celular: true, inicioTemporal: true, finTemporal: true, cargoAnterior: true, rolAnterior: true,
  rol: true, activo: true, suspendidoHasta: true, inactivoDefinitivoEn: true,
  esAdmin: true, nacional: true, zonaId: true, zona: { select: { nombre: true } },
  regionales: { select: { regionalId: true, regional: { select: { abreviacion: true } } } },
};

// ¿Esta persona es de mi equipo? Para el administrador y los gestores, todos los de sus roles (menos administradores).
// Para los demás, todas sus regionales deben estar dentro de mi alcance.
function esDeMiEquipo(u, a) {
  if (!u || u.id === a.yoId || u.esAdmin || !a.roles.includes(u.rol)) return false;
  if (a.pais) return true;
  return !u.nacional && u.regionales.length > 0 && u.regionales.every((r) => a.ids.has(r.regionalId));
}

// Zona, regionales o nacional según el rol. Devuelve los datos a guardar o { error }.
function ubicacionDe(rol, cargo, body, a) {
  const tipo = UBICACION[rol];
  if (tipo === "nacional") return { nacional: true, zonaId: null, elegidas: [], texto: "Nacional" };
  if (tipo === "zona") {
    const zona = a.zonas.find((z) => z.id === Number(body.zonaId));
    if (!zona) return { error: "Elige la zona" };
    return { nacional: false, zonaId: zona.id, elegidas: [], texto: zona.nombre };
  }
  const pedidas = Array.isArray(body.regionales) ? [...new Set(body.regionales.map(String))] : [];
  if (!pedidas.length) return { error: "Elige al menos una regional" };
  // Analistas y aprendices pertenecen a una sola regional; el coordinador puede tener varias
  if (rol === "analista" && pedidas.length > 1) return { error: "El analista pertenece a una sola regional" };
  const elegidas = a.regionales.filter((r) => pedidas.includes(r.abreviacion));
  if (elegidas.length !== pedidas.length) return { error: "Solo puedes asignar regionales de tu alcance", estado: 403 };
  return { nacional: false, zonaId: null, elegidas, texto: [...pedidas].sort().join(", ") };
}

// Lo que se envía a la pantalla
const paraPantalla = ({ esAdmin, regionales, zona, ...u }) => ({
  ...u, zona: zona?.nombre ?? null, regionales: regionales.map((r) => r.regional.abreviacion).sort(),
});

async function buscarDeMiEquipo(req, res) {
  const a = await miAlcance(req);
  const u = await prisma.usuario.findUnique({ where: { id: Number(req.params.id) }, select: campos });
  if (!esDeMiEquipo(u, a)) {
    res.status(404).json({ error: "Esa persona no está en tu equipo" });
    return null;
  }
  return u;
}

// Guarda el cambio y su historial juntos: o quedan los dos o ninguno
const conHistorial = (req, usuarioId, data, accion, detalle = null) =>
  prisma.$transaction([
    prisma.usuario.update({ where: { id: usuarioId }, data }),
    prisma.historialUsuario.create({ data: { usuarioId, autorId: req.usuario.sub, accion, detalle } }),
  ]);

// GET /api/equipo/opciones  (roles, cargos de cada rol y regionales que puedo asignar, para el formulario)
router.get("/opciones", async (req, res) => {
  const a = await miAlcance(req);
  res.json({
    roles: a.roles,
    apruebaEncargos: a.apruebaEncargos,
    cargos: Object.fromEntries(a.roles.map((r) => [r, CARGOS[r]])),
    ubicacion: Object.fromEntries(a.roles.map((r) => [r, UBICACION[r]])),
    regionales: a.regionales.map((r) => r.abreviacion),
    zonas: a.zonas,
  });
});

// GET /api/equipo
router.get("/", async (req, res) => {
  const a = await miAlcance(req);
  const candidatos = await prisma.usuario.findMany({
    where: a.pais
      ? { rol: { in: a.roles }, esAdmin: false }
      : { rol: { in: a.roles }, esAdmin: false, nacional: false, regionales: { some: { regionalId: { in: [...a.ids] } } } },
    select: campos,
    orderBy: { nombre: "asc" },
  });
  res.json(candidatos.filter((u) => esDeMiEquipo(u, a)).map(paraPantalla));
});

// POST /api/equipo  { nombre, correo, cargo, celular, rol, regionales: ["ATN", ...] | zonaId, inicioTemporal, finTemporal }
router.post("/", async (req, res) => {
  const a = await miAlcance(req);
  const nombre = limpio(req.body.nombre, 120);
  const cargo = limpio(req.body.cargo, 80);
  const celular = limpio(req.body.celular, 20) || null;
  const correo = limpio(req.body.correo, 120).toLowerCase();
  const rol = req.body.rol;

  if (!nombre || !cargo) return res.status(400).json({ error: "Nombre y cargo son obligatorios" });
  if (!CORREO_VALIDO.test(correo)) return res.status(400).json({ error: "Correo no válido" });
  if (!a.roles.includes(rol)) return res.status(403).json({ error: `Solo puedes agregar: ${a.roles.join(", ")}` });
  if (!CARGOS[rol].includes(cargo)) return res.status(400).json({ error: "Elige un cargo de la lista" });
  const fechas = fechasDelCargo(cargo, req.body.inicioTemporal, req.body.finTemporal);
  if (fechas.error) return res.status(400).json({ error: fechas.error });
  const lugar = ubicacionDe(rol, cargo, req.body, a);
  if (lugar.error) return res.status(lugar.estado ?? 400).json({ error: lugar.error });

  const temporal = generarTemporal();
  try {
    const u = await prisma.$transaction(async (tx) => {
      const nuevo = await tx.usuario.create({
        data: {
          nombre, correo, cargo, celular, rol,
          nacional: lugar.nacional, zonaId: lugar.zonaId,
          inicioTemporal: fechas.inicio, finTemporal: fechas.fin,
          passwordHash: await cifrar(temporal),
          debeCambiarPassword: true,
          vencimientoPassword: vencimientoTemporal(),
          regionales: { create: lugar.elegidas.map((r) => ({ regionalId: r.id })) },
        },
        select: { id: true, nombre: true },
      });
      await tx.historialUsuario.create({
        data: { usuarioId: nuevo.id, autorId: req.usuario.sub, accion: "creado", detalle: `${rol} · ${lugar.texto}` },
      });
      return nuevo;
    });
    res.status(201).json({ usuario: u, passwordTemporal: temporal });
  } catch (e) {
    if (e.code === "P2002") return res.status(409).json({ error: "Ya existe un usuario con ese correo" });
    throw e;
  }
});

// PATCH /api/equipo/:id  { nombre, correo, cargo, celular, rol, regionales | zonaId, inicioTemporal, finTemporal }
// Corrige los datos de una persona de mi equipo: un dato errado, un cambio de regional o de teléfono.
router.patch("/:id", async (req, res) => {
  const u = await buscarDeMiEquipo(req, res);
  if (!u) return;
  const a = await miAlcance(req);
  const nombre = limpio(req.body.nombre, 120);
  const cargo = limpio(req.body.cargo, 80);
  const celular = limpio(req.body.celular, 20) || null;
  const correo = limpio(req.body.correo, 120).toLowerCase();
  const rol = req.body.rol;

  if (!nombre || !cargo) return res.status(400).json({ error: "Nombre y cargo son obligatorios" });
  if (!CORREO_VALIDO.test(correo)) return res.status(400).json({ error: "Correo no válido" });
  if (!a.roles.includes(rol)) return res.status(403).json({ error: `Solo puedes asignar: ${a.roles.join(", ")}` });
  // Un cargo que ya tenía (de antes de la lista) se puede conservar; uno nuevo debe ser de la lista
  if (cargo !== u.cargo && !CARGOS[rol].includes(cargo)) return res.status(400).json({ error: "Elige un cargo de la lista" });
  const lugar = ubicacionDe(rol, cargo, req.body, a);
  if (lugar.error) return res.status(lugar.estado ?? 400).json({ error: lugar.error });

  // Las fechas solo se validan si cambiaron (una ya vencida se puede dejar como está)
  const texto = (d) => (d ? d.toISOString().slice(0, 10) : "");
  const pedida = (v) => (v ? String(v).slice(0, 10) : "");
  let inicio = u.inicioTemporal;
  let fin = u.finTemporal;
  if (cargo !== u.cargo || pedida(req.body.inicioTemporal) !== texto(u.inicioTemporal) || pedida(req.body.finTemporal) !== texto(u.finTemporal)) {
    const f = fechasDelCargo(cargo, req.body.inicioTemporal, req.body.finTemporal);
    if (f.error) return res.status(400).json({ error: f.error });
    ({ inicio, fin } = f);
  }
  // Al pasar a un encargo se guarda el cargo que tenía, para volver a él si no se aprueba
  let anterior = { cargo: u.cargoAnterior, rol: u.rolAnterior };
  if (tipoTemporal(cargo) !== "encargo") anterior = { cargo: null, rol: null };
  else if (tipoTemporal(u.cargo) !== "encargo") anterior = { cargo: u.cargo, rol: u.rol };

  // Qué cambió, para el historial
  const antes = paraPantalla(u);
  const cambios = [];
  const comparar = (campo, viejo, nuevo) => { if ((viejo ?? "") !== (nuevo ?? "")) cambios.push(`${campo}: ${viejo || "—"} → ${nuevo || "—"}`); };
  comparar("nombre", antes.nombre, nombre);
  comparar("correo", antes.correo, correo);
  comparar("cargo", antes.cargo, cargo);
  comparar("celular", antes.celular, celular);
  comparar("rol", antes.rol, rol);
  const lugarAntes = u.nacional ? "Nacional" : antes.zona ?? antes.regionales.join(", ");
  comparar("ubicación", lugarAntes, lugar.texto);
  comparar("inicio", texto(u.inicioTemporal), texto(inicio));
  comparar("fin", texto(u.finTemporal), texto(fin));
  if (!cambios.length) return res.json({ mensaje: "No había cambios" });

  try {
    await prisma.$transaction([
      prisma.usuarioRegional.deleteMany({ where: { usuarioId: u.id } }),
      prisma.usuario.update({
        where: { id: u.id },
        data: {
          nombre, correo, cargo, celular, rol, inicioTemporal: inicio, finTemporal: fin,
          nacional: lugar.nacional, zonaId: lugar.zonaId,
          cargoAnterior: anterior.cargo, rolAnterior: anterior.rol,
          // Si cambió la fecha de fin, se vuelve a avisar cuando llegue
          ...(texto(fin) !== texto(u.finTemporal) && { avisoTemporalEn: null }),
          regionales: { create: lugar.elegidas.map((r) => ({ regionalId: r.id })) },
        },
      }),
      prisma.historialUsuario.create({ data: { usuarioId: u.id, autorId: req.usuario.sub, accion: "editado", detalle: cambios.join(" · ").slice(0, 200) } }),
    ]);
  } catch (e) {
    if (e.code === "P2002") return res.status(409).json({ error: "Ya existe un usuario con ese correo" });
    throw e;
  }
  res.json({ mensaje: `Se guardaron los cambios de ${nombre}` });
});

// POST /api/equipo/:id/encargo
//   { aprobado: true }                          pasó el período de prueba: se quita la (E)
//   { aprobado: false, cargo, rol }             no lo pasó y sigue en la compañía con el cargo que se elija
//   { aprobado: false, sale: true }             no lo pasó y sale de la compañía: queda inactivo definitivamente
router.post("/:id/encargo", async (req, res) => {
  const a = await miAlcance(req);
  if (!a.apruebaEncargos) return res.status(403).json({ error: "El período de prueba lo aprueban la subgerencia, los gestores y el administrador" });
  const u = await buscarDeMiEquipo(req, res);
  if (!u) return;
  if (tipoTemporal(u.cargo) !== "encargo") return res.status(400).json({ error: `${u.nombre} no está en encargo` });
  const limpiar = { inicioTemporal: null, finTemporal: null, cargoAnterior: null, rolAnterior: null, avisoTemporalEn: null };
  const corto = (c) => c.replace(/\s*•\s*Sistemas$/, "");

  if (req.body.aprobado === true) {
    const cargo = sinEncargo(u.cargo);
    await conHistorial(req, u.id, { cargo, ...limpiar }, "encargo aprobado", `${u.cargo} → ${cargo}`);
    return res.json({ mensaje: `${u.nombre} pasó el período de prueba: ahora es ${corto(cargo)}` });
  }

  if (req.body.sale === true) {
    await conHistorial(req, u.id, { ...limpiar, activo: false, suspendidoHasta: null, inactivoDefinitivoEn: new Date() },
      "encargo no aprobado", `${u.cargo} · sale de la compañía`);
    return res.json({ mensaje: `${u.nombre} quedó inactivo definitivamente` });
  }

  const { cargo, rol } = req.body;
  if (!a.roles.includes(rol) || !CARGOS[rol].includes(cargo) || tipoTemporal(cargo) === "encargo") {
    return res.status(400).json({ error: "Elige el cargo al que vuelve" });
  }
  await conHistorial(req, u.id, { cargo, rol, ...limpiar }, "encargo no aprobado", `${u.cargo} → ${cargo}`);
  res.json({ mensaje: `${u.nombre} queda como ${corto(cargo)}` });
});

// POST /api/equipo/:id/suspender  { hasta?: "2026-11-20" }
// Inactivo temporalmente. Con fecha: vuelve a entrar ese día. Sin fecha: hasta que lo reactiven.
router.post("/:id/suspender", async (req, res) => {
  const u = await buscarDeMiEquipo(req, res);
  if (!u) return;
  if (u.inactivoDefinitivoEn) return res.status(400).json({ error: `${u.nombre} está inactivo definitivamente; reactívalo primero` });
  const hasta = req.body.hasta ? String(req.body.hasta) : "";

  if (!hasta) {
    await conHistorial(req, u.id, { activo: false, suspendidoHasta: null }, "inactivado temporalmente", "Sin fecha de regreso");
    return res.json({ mensaje: `${u.nombre} quedó inactivo temporalmente hasta que lo reactiven` });
  }
  const dia = new Date(`${hasta}T00:00:00`);
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const maximo = new Date(hoy);
  maximo.setFullYear(maximo.getFullYear() + 1);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(hasta) || isNaN(dia) || dia <= hoy || dia > maximo) {
    return res.status(400).json({ error: "La fecha de regreso debe ser posterior a hoy y dentro del próximo año" });
  }
  await conHistorial(req, u.id, { activo: true, suspendidoHasta: dia }, "inactivado temporalmente", `Regresa el ${hasta}`);
  res.json({ mensaje: `${u.nombre} quedó inactivo temporalmente hasta el ${hasta}` });
});

// POST /api/equipo/:id/reactivar
router.post("/:id/reactivar", async (req, res) => {
  const u = await buscarDeMiEquipo(req, res);
  if (!u) return;
  await conHistorial(req, u.id, { activo: true, suspendidoHasta: null, inactivoDefinitivoEn: null }, "reactivado");
  res.json({ mensaje: `${u.nombre} ya puede entrar` });
});

// POST /api/equipo/:id/inactivar-definitivo  (ya no es parte de la compañía)
// No vuelve a entrar ni recibe el informe diario de POS.
// Los inactivos temporalmente sí lo reciben, para que lo tengan en su correo.
router.post("/:id/inactivar-definitivo", async (req, res) => {
  const u = await buscarDeMiEquipo(req, res);
  if (!u) return;
  if (u.inactivoDefinitivoEn) return res.status(400).json({ error: `${u.nombre} ya está inactivo definitivamente` });
  await conHistorial(req, u.id, { activo: false, suspendidoHasta: null, inactivoDefinitivoEn: new Date() }, "inactivado definitivamente");
  res.json({ mensaje: `${u.nombre} quedó inactivo definitivamente` });
});

// POST /api/equipo/:id/restablecer  (contraseña temporal nueva)
router.post("/:id/restablecer", async (req, res) => {
  const u = await buscarDeMiEquipo(req, res);
  if (!u) return;
  const temporal = generarTemporal();
  await conHistorial(req, u.id, {
    passwordHash: await cifrar(temporal), debeCambiarPassword: true, vencimientoPassword: vencimientoTemporal(),
  }, "contraseña restablecida");
  res.json({ correo: u.correo, passwordTemporal: temporal });
});

export default router;