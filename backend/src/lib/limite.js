// Límite de intentos de inicio de sesión, guardado en memoria (se reinicia si se reinicia el servidor).
// Cuenta los intentos fallidos por correo y por dirección IP. Al pasar el límite, bloquea un rato.
const MAX_POR_CORREO = 5;
const MAX_POR_IP = 20;
const VENTANA_MS = 15 * 60 * 1000; // 15 minutos

const fallos = new Map(); // clave -> { cuenta, desde }

function vigente(clave) {
  const f = fallos.get(clave);
  if (f && Date.now() - f.desde > VENTANA_MS) {
    fallos.delete(clave);
    return null;
  }
  return f;
}

const claves = (req, correo) => [[`ip:${req.ip}`, MAX_POR_IP], [`correo:${correo}`, MAX_POR_CORREO]];

// Devuelve los minutos que faltan si está bloqueado, o 0 si puede intentar
export function minutosBloqueo(req, correo) {
  for (const [clave, max] of claves(req, correo)) {
    const f = vigente(clave);
    if (f && f.cuenta >= max) return Math.ceil((f.desde + VENTANA_MS - Date.now()) / 60000);
  }
  return 0;
}

export function registrarFallo(req, correo) {
  for (const [clave] of claves(req, correo)) {
    const f = vigente(clave);
    if (f) f.cuenta++;
    else fallos.set(clave, { cuenta: 1, desde: Date.now() });
  }
}

// Al entrar bien se limpian los fallos de ese correo (los de la IP se mantienen)
export function limpiarFallos(correo) {
  fallos.delete(`correo:${correo}`);
}

// Para que la memoria no crezca sin límite
setInterval(() => {
  for (const clave of fallos.keys()) vigente(clave);
}, VENTANA_MS).unref();

export function respuestaBloqueo(res, minutos) {
  return res.status(429).json({
    error: `Demasiados intentos fallidos. Intenta de nuevo en ${minutos} minuto(s).`,
  });
}
