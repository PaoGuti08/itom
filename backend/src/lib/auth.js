import jwt from "jsonwebtoken";
import { prisma } from "./prisma.js";

export function firmarToken(u) {
  return jwt.sign(
    { sub: u.id, rol: u.rol, esAdmin: u.esAdmin, debeCambiar: u.debeCambiarPassword },
    process.env.JWT_SECRET,
    { expiresIn: "8h" }
  );
}

// Deja pasar solo a quien envía un token válido.
// En cada petición se consulta el usuario en la base: si lo desactivan, lo suspenden o le cambian
// el rol, el cambio aplica de inmediato aunque su token todavía no haya vencido.
export async function requiereSesion(req, res, next) {
  const [tipo, token] = (req.headers.authorization || "").split(" ");
  if (tipo !== "Bearer" || !token) {
    return res.status(401).json({ error: "Debe iniciar sesión" });
  }
  let datos;
  try {
    datos = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ error: "Sesión inválida o vencida" });
  }
  const u = await prisma.usuario.findUnique({
    where: { id: datos.sub },
    select: { id: true, rol: true, esAdmin: true, activo: true, debeCambiarPassword: true, suspendidoHasta: true },
  });
  if (!u || !u.activo || (u.suspendidoHasta && u.suspendidoHasta > new Date())) {
    return res.status(401).json({ error: "Tu sesión ya no es válida. Vuelve a iniciar sesión." });
  }
  req.usuario = { ...datos, rol: u.rol, esAdmin: u.esAdmin, debeCambiar: u.debeCambiarPassword };
  if (req.usuario.debeCambiar && req.path !== "/cambiar-password") {
    return res.status(403).json({ error: "Debe cambiar su contraseña temporal" });
  }
  next();
}

// Deja pasar solo a ciertos roles
export function requiereRol(...roles) {
  return (req, res, next) =>
    roles.includes(req.usuario.rol)
      ? next()
      : res.status(403).json({ error: "No tiene permiso para esta acción" });
}

export function requiereAdmin(req, res, next) {
  return req.usuario.esAdmin
    ? next()
    : res.status(403).json({ error: "Solo un administrador puede gestionar usuarios" });
}