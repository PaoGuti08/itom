import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requiereSesion } from "../lib/auth.js";
import { CARGOS } from "../lib/cargos.js";

// Lista de invitados autorizados. La administra subgerencia (y el administrador de ITOM).
// Un invitado es un usuario con rol "invitado" y sin contraseña: entra con un código por correo.
const router = Router();
router.use(requiereSesion);
router.use((req, res, next) =>
  req.usuario.rol === "subgerencia" || req.usuario.esAdmin
    ? next()
    : res.status(403).json({ error: "Solo subgerencia puede administrar los invitados" })
);

const CORREO_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const limpio = (v, max) => String(v ?? "").trim().slice(0, max);

// GET /api/invitados  (con cuántas veces ha entrado cada uno y cuándo fue la última)
router.get("/", async (req, res) => {
  const invitados = await prisma.usuario.findMany({
    where: { rol: "invitado" },
    select: {
      id: true, nombre: true, correo: true, cargo: true, activo: true, creadoEn: true,
      _count: { select: { ingresos: true } },
      ingresos: { select: { fecha: true }, orderBy: { fecha: "desc" }, take: 1 },
    },
    orderBy: { nombre: "asc" },
  });
  res.json(invitados.map(({ _count, ingresos, ...i }) => ({
    ...i, ingresos: _count.ingresos, ultimoIngreso: ingresos[0]?.fecha ?? null,
  })));
});

// POST /api/invitados  { nombre, correo, cargo }
router.post("/", async (req, res) => {
  const nombre = limpio(req.body.nombre, 120);
  const cargo = limpio(req.body.cargo, 80);
  const correo = limpio(req.body.correo, 120).toLowerCase();
  if (!nombre || !cargo) return res.status(400).json({ error: "Nombre y cargo son obligatorios" });
  if (!CORREO_VALIDO.test(correo)) return res.status(400).json({ error: "Correo no válido" });
  if (!CARGOS.invitado.includes(cargo)) return res.status(400).json({ error: "Elige un cargo de la lista" });

  try {
    const u = await prisma.usuario.create({
      data: {
        nombre, correo, cargo, rol: "invitado",
        passwordHash: null, debeCambiarPassword: false,
        nacional: true, // consulta todas las regionales
      },
      select: { id: true },
    });
    res.status(201).json(u);
  } catch (e) {
    if (e.code === "P2002") return res.status(409).json({ error: "Ya existe un usuario con ese correo" });
    throw e;
  }
});

// GET /api/invitados/cargos  (lista para el formulario)
router.get("/cargos", (req, res) => res.json(CARGOS.invitado));

// PATCH /api/invitados/:id  { nombre?, correo?, cargo?, activo? }
router.patch("/:id", async (req, res) => {
  const id = Number(req.params.id);
  const invitado = await prisma.usuario.findFirst({ where: { id, rol: "invitado" } });
  if (!invitado) return res.status(404).json({ error: "Invitado no encontrado" });

  const datos = {};
  if (req.body.nombre !== undefined) datos.nombre = limpio(req.body.nombre, 120);
  if (req.body.correo !== undefined) datos.correo = limpio(req.body.correo, 120).toLowerCase();
  if (req.body.cargo !== undefined) datos.cargo = limpio(req.body.cargo, 80);
  if (req.body.activo !== undefined) datos.activo = req.body.activo === true;
  if (datos.nombre === "" || datos.cargo === "") {
    return res.status(400).json({ error: "Nombre y cargo son obligatorios" });
  }
  if (datos.correo !== undefined && !CORREO_VALIDO.test(datos.correo)) return res.status(400).json({ error: "Correo no válido" });
  // Un cargo que ya tenía (de antes de la lista) se puede conservar; uno nuevo debe ser de la lista
  if (datos.cargo !== undefined && datos.cargo !== invitado.cargo && !CARGOS.invitado.includes(datos.cargo)) {
    return res.status(400).json({ error: "Elige un cargo de la lista" });
  }
  try {
    await prisma.usuario.update({ where: { id }, data: datos });
  } catch (e) {
    if (e.code === "P2002") return res.status(409).json({ error: "Ya existe un usuario con ese correo" });
    throw e;
  }
  res.json({ mensaje: "Invitado actualizado" });
});

export default router;