import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requiereSesion } from "../lib/auth.js";
import { generarTemporal, cifrar, vencimientoTemporal } from "../lib/password.js";

// Mi equipo: administración delegada de usuarios.
// Subgerencia administra coordinadores y analistas de su zona; el coordinador, analistas de sus regionales;
// el administrador, coordinadores y analistas de todas las regionales.
const router = Router();
router.use(requiereSesion, (req, res, next) =>
  ["subgerencia", "coordinador"].includes(req.usuario.rol) || req.usuario.esAdmin
    ? next()
    : res.status(403).json({ error: "No tienes permiso para administrar usuarios" })
);

const CORREO_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const limpio = (v, max) => String(v ?? "").trim().slice(0, max);
const ROLES_A_CARGO = { subgerencia: ["coordinador", "analista"], coordinador: ["analista"] };

// Qué puede administrar quien hace la petición: roles y regionales.
// Se consulta en la base (no en el token) para que un cambio de zona o regionales aplique de inmediato.
async function miAlcance(req) {
  const yo = await prisma.usuario.findUnique({
    where: { id: req.usuario.sub },
    select: { id: true, rol: true, esAdmin: true, zonaId: true, regionales: { select: { regional: { select: { id: true, abreviacion: true } } } } },
  });
  let regionales = [];
  let roles = ROLES_A_CARGO[yo?.rol] ?? [];
  if (yo?.esAdmin) {
    // El administrador ve a coordinadores y analistas de todas las regionales
    roles = ["coordinador", "analista"];
    regionales = await prisma.regional.findMany({ select: { id: true, abreviacion: true } });
  } else if (yo?.rol === "subgerencia" && yo.zonaId) {
    regionales = await prisma.regional.findMany({ where: { zonaId: yo.zonaId }, select: { id: true, abreviacion: true } });
  } else if (yo?.rol === "coordinador") {
    regionales = yo.regionales.map((r) => r.regional);
  }
  regionales.sort((a, b) => a.abreviacion.localeCompare(b.abreviacion));
  return { yoId: yo?.id, roles, regionales, ids: new Set(regionales.map((r) => r.id)) };
}

const campos = {
  id: true, nombre: true, correo: true, cargo: true, celular: true, rol: true, activo: true, suspendidoHasta: true, inactivoDefinitivoEn: true,
  esAdmin: true, nacional: true,
  regionales: { select: { regionalId: true, regional: { select: { abreviacion: true } } } },
};

// ¿Esta persona es de mi equipo? Todas sus regionales deben estar dentro de mi alcance.
function esDeMiEquipo(u, a) {
  return u && u.id !== a.yoId && !u.esAdmin && !u.nacional && a.roles.includes(u.rol)
    && u.regionales.length > 0 && u.regionales.every((r) => a.ids.has(r.regionalId));
}

// Lo que se envía a la pantalla
const paraPantalla = ({ esAdmin, nacional, regionales, ...u }) => ({
  ...u, regionales: regionales.map((r) => r.regional.abreviacion).sort(),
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

// GET /api/equipo/opciones  (roles y regionales que puedo asignar, para el formulario)
router.get("/opciones", async (req, res) => {
  const a = await miAlcance(req);
  res.json({ roles: a.roles, regionales: a.regionales.map((r) => r.abreviacion) });
});

// GET /api/equipo
router.get("/", async (req, res) => {
  const a = await miAlcance(req);
  const candidatos = await prisma.usuario.findMany({
    where: { rol: { in: a.roles }, esAdmin: false, nacional: false, regionales: { some: { regionalId: { in: [...a.ids] } } } },
    select: campos,
    orderBy: { nombre: "asc" },
  });
  res.json(candidatos.filter((u) => esDeMiEquipo(u, a)).map(paraPantalla));
});

// POST /api/equipo  { nombre, correo, cargo, rol, regionales: ["ATN", ...] }
router.post("/", async (req, res) => {
  const a = await miAlcance(req);
  const nombre = limpio(req.body.nombre, 120);
  const cargo = limpio(req.body.cargo, 80);
  const celular = limpio(req.body.celular, 20) || null;
  const correo = limpio(req.body.correo, 120).toLowerCase();
  const rol = req.body.rol;
  const pedidas = Array.isArray(req.body.regionales) ? [...new Set(req.body.regionales.map(String))] : [];

  if (!nombre || !cargo) return res.status(400).json({ error: "Nombre y cargo son obligatorios" });
  if (!CORREO_VALIDO.test(correo)) return res.status(400).json({ error: "Correo no válido" });
  if (!a.roles.includes(rol)) return res.status(403).json({ error: `Solo puedes agregar: ${a.roles.join(", ")}` });
  if (!pedidas.length) return res.status(400).json({ error: "Elige al menos una regional" });
  const elegidas = a.regionales.filter((r) => pedidas.includes(r.abreviacion));
  if (elegidas.length !== pedidas.length) return res.status(403).json({ error: "Solo puedes asignar regionales de tu alcance" });

  const temporal = generarTemporal();
  try {
    const u = await prisma.$transaction(async (tx) => {
      const nuevo = await tx.usuario.create({
        data: {
          nombre, correo, cargo, celular, rol,
          passwordHash: await cifrar(temporal),
          debeCambiarPassword: true,
          vencimientoPassword: vencimientoTemporal(),
          regionales: { create: elegidas.map((r) => ({ regionalId: r.id })) },
        },
        select: { id: true, nombre: true },
      });
      await tx.historialUsuario.create({
        data: { usuarioId: nuevo.id, autorId: req.usuario.sub, accion: "creado", detalle: `${rol} · ${pedidas.join(", ")}` },
      });
      return nuevo;
    });
    res.status(201).json({ usuario: u, passwordTemporal: temporal });
  } catch (e) {
    if (e.code === "P2002") return res.status(409).json({ error: "Ya existe un usuario con ese correo" });
    throw e;
  }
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