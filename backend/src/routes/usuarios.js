import { Router } from "express";
import { Rol } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { requiereSesion, requiereAdmin } from "../lib/auth.js";
import { generarTemporal, cifrar, vencimientoTemporal } from "../lib/password.js";

const router = Router();
router.use(requiereSesion, requiereAdmin);

const ROLES = Object.values(Rol);
const CORREO_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Campos que se devuelven (nunca el hash de la contraseña)
const campos = {
  id: true, correo: true, nombre: true, cargo: true, celular: true, rol: true,
  esAdmin: true, activo: true, debeCambiarPassword: true, vencimientoPassword: true,
  nacional: true,
  zona: { select: { nombre: true } },
  regionales: { select: { regional: { select: { abreviacion: true } } } },
};

// Convierte ["ATN", "ATO"] en los id de esas regionales.
// Si alguna no existe, devuelve el mensaje de error.
async function buscarRegionales(lista) {
  if (!Array.isArray(lista)) return { error: "regionales debe ser una lista, por ejemplo [\"ATN\", \"ATO\"]" };
  const abreviaciones = [...new Set(lista.map((a) => String(a).trim().toUpperCase()))];
  const encontradas = await prisma.regional.findMany({
    where: { abreviacion: { in: abreviaciones } },
    select: { id: true, abreviacion: true },
  });
  const faltan = abreviaciones.filter((a) => !encontradas.some((r) => r.abreviacion === a));
  if (faltan.length) return { error: `Regionales que no existen: ${faltan.join(", ")}` };
  return { ids: encontradas.map((r) => r.id) };
}

router.get("/", async (req, res) => {
  res.json(await prisma.usuario.findMany({ select: campos, orderBy: { nombre: "asc" } }));
});

router.post("/", async (req, res) => {
  const correo = String(req.body.correo || "").trim().toLowerCase();
  const nombre = String(req.body.nombre || "").trim();
  const cargo = String(req.body.cargo || "").trim();
  const celular = String(req.body.celular || "").trim().slice(0, 20) || null;
  const { rol, zona, regionales = [], nacional = false, esAdmin = false } = req.body;

  if (!CORREO_VALIDO.test(correo)) return res.status(400).json({ error: "Correo no válido" });
  if (!nombre || !cargo) return res.status(400).json({ error: "Nombre y cargo son obligatorios" });
  if (!ROLES.includes(rol)) return res.status(400).json({ error: `Rol no válido. Use: ${ROLES.join(", ")}` });

  const r = await buscarRegionales(regionales);
  if (r.error) return res.status(400).json({ error: r.error });

  const temporal = generarTemporal();
  try {
    const usuario = await prisma.usuario.create({
      data: {
        correo, nombre, cargo, celular, rol,
        nacional: nacional === true,
        esAdmin: esAdmin === true,
        passwordHash: await cifrar(temporal),
        debeCambiarPassword: true,
        vencimientoPassword: vencimientoTemporal(),
        ...(zona && { zona: { connect: { nombre: zona } } }),
        regionales: { create: r.ids.map((regionalId) => ({ regionalId })) },
      },
      select: campos,
    });
    res.status(201).json({ usuario, passwordTemporal: temporal });
  } catch (e) {
    if (e.code === "P2002") return res.status(409).json({ error: "Ya existe un usuario con ese correo" });
    if (e.code === "P2025") return res.status(400).json({ error: "La zona no existe" });
    throw e;
  }
});

router.patch("/:id", async (req, res) => {
  const id = Number(req.params.id);
  const { nombre, cargo, celular, rol, zona, regionales, nacional, activo, esAdmin } = req.body;

  if (rol !== undefined && !ROLES.includes(rol)) return res.status(400).json({ error: "Rol no válido" });
  if (id === req.usuario.sub && (activo === false || esAdmin === false)) {
    return res.status(400).json({ error: "No puede desactivarse ni quitarse el permiso de administrador a sí mismo" });
  }

  const data = {};
  if (nombre !== undefined) data.nombre = String(nombre).trim();
  if (cargo !== undefined) data.cargo = String(cargo).trim();
  if (celular !== undefined) data.celular = String(celular ?? "").trim().slice(0, 20) || null;
  if (rol !== undefined) data.rol = rol;
  if (nacional !== undefined) data.nacional = nacional === true;
  if (activo !== undefined) data.activo = activo === true;
  if (esAdmin !== undefined) data.esAdmin = esAdmin === true;
  if (zona !== undefined) {
    data.zona = zona ? { connect: { nombre: zona } } : { disconnect: true };
  }
  if (regionales !== undefined) {
    const r = await buscarRegionales(regionales);
    if (r.error) return res.status(400).json({ error: r.error });
    // Reemplaza la lista completa: borra las anteriores y crea las nuevas
    data.regionales = { deleteMany: {}, create: r.ids.map((regionalId) => ({ regionalId })) };
  }

  try {
    res.json(await prisma.usuario.update({ where: { id }, data, select: campos }));
  } catch (e) {
    if (e.code === "P2025") return res.status(404).json({ error: "Usuario o zona no encontrado" });
    throw e;
  }
});

router.post("/:id/restablecer", async (req, res) => {
  const temporal = generarTemporal();
  try {
    const u = await prisma.usuario.update({
      where: { id: Number(req.params.id) },
      data: { passwordHash: await cifrar(temporal), debeCambiarPassword: true, vencimientoPassword: vencimientoTemporal() },
      select: { correo: true },
    });
    res.json({ correo: u.correo, passwordTemporal: temporal });
  } catch (e) {
    if (e.code === "P2025") return res.status(404).json({ error: "Usuario no encontrado" });
    throw e;
  }
});

export default router;