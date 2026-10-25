import jwt from "jsonwebtoken";

export function firmarToken(u) {
  return jwt.sign(
    { sub: u.id, rol: u.rol, esAdmin: u.esAdmin, debeCambiar: u.debeCambiarPassword, regionalId: u.regionalId },
    process.env.JWT_SECRET,
    { expiresIn: "8h" }
  );
}

// Deja pasar solo a quien envía un token válido
export function requiereSesion(req, res, next) {
  const [tipo, token] = (req.headers.authorization || "").split(" ");
  if (tipo !== "Bearer" || !token) {
    return res.status(401).json({ error: "Debe iniciar sesión" });
  }
  try {
    req.usuario = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ error: "Sesión inválida o vencida" });
  }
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