import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { verificar, cifrar, cumplePolitica } from "../lib/password.js";
import { firmarToken, requiereSesion } from "../lib/auth.js";
import { describirAlcance } from "../lib/alcance.js";

const router = Router();

router.post("/login", async (req, res) => {
  const correo = String(req.body.correo || "").trim().toLowerCase();
  const password = String(req.body.password || "");
  const u = await prisma.usuario.findUnique({
    where: { correo },
    include: { zona: true, regionales: { include: { regional: true } } },
  });

  if (!u || !u.activo || !(await verificar(password, u.passwordHash))) {
    return res.status(401).json({ error: "Correo o contraseña incorrectos" });
  }
  if (u.debeCambiarPassword && u.vencimientoPassword < new Date()) {
    return res.status(401).json({ error: "La contraseña temporal venció. Solicite una nueva al administrador" });
  }

  await prisma.ingreso.create({ data: { usuarioId: u.id } }); // para medir el uso de ITOM
  
  res.json({
    token: firmarToken(u),
    usuario: {
      nombre: u.nombre, cargo: u.cargo, rol: u.rol, esAdmin: u.esAdmin,
      debeCambiarPassword: u.debeCambiarPassword, alcance: describirAlcance(u),
    },
  });
});

router.post("/cambiar-password", requiereSesion, async (req, res) => {
  const actual = String(req.body.actual || "");
  const nueva = String(req.body.nueva || "");
  const u = await prisma.usuario.findUnique({ where: { id: req.usuario.sub } });

  if (!u || !(await verificar(actual, u.passwordHash))) {
    return res.status(400).json({ error: "La contraseña actual no es correcta" });
  }
  if (!cumplePolitica(nueva)) {
    return res.status(400).json({ error: "La contraseña debe tener mínimo 8 caracteres, una mayúscula y un número" });
  }
  if (nueva === actual) {
    return res.status(400).json({ error: "La nueva contraseña debe ser distinta de la actual" });
  }
  const actualizado = await prisma.usuario.update({
    where: { id: u.id },
    data: { passwordHash: await cifrar(nueva), debeCambiarPassword: false, vencimientoPassword: null },
  });
  res.json({ mensaje: "Contraseña actualizada", token: firmarToken(actualizado) });
});

router.get("/yo", requiereSesion, async (req, res) => {
  const u = await prisma.usuario.findUnique({
    where: { id: req.usuario.sub },
    select: { correo: true, nombre: true, cargo: true, rol: true, esAdmin: true },
  });
  res.json(u);
});

export default router;