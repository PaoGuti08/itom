import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { verificar, cifrar, cumplePolitica } from "../lib/password.js";
import { firmarToken, requiereSesion } from "../lib/auth.js";
import { describirAlcance } from "../lib/alcance.js";
import { enviarCorreo } from "../lib/correo.js";
import {
  generarCodigo, cifrarCodigo, verificarCodigo, MINUTOS_CODIGO, MAX_INTENTOS, ESPERA_REENVIO,
} from "../lib/codigo.js";
import { minutosBloqueo, registrarFallo, limpiarFallos, respuestaBloqueo } from "../lib/limite.js";

const router = Router();

// Evita que un nombre con < o > se vuelva HTML dentro del correo
const escaparHtml = (t) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const CON_ALCANCE = { zona: true, regionales: { include: { regional: true } } };

// Registra el ingreso (para medir el uso) y arma la respuesta con el token
async function abrirSesion(u, res) {
  await prisma.ingreso.create({ data: { usuarioId: u.id } });
  res.json({
    token: firmarToken(u),
    usuario: {
      nombre: u.nombre, cargo: u.cargo, rol: u.rol, esAdmin: u.esAdmin,
      debeCambiarPassword: u.debeCambiarPassword, alcance: describirAlcance(u),
    },
  });
}

router.post("/login", async (req, res) => {
  const correo = String(req.body.correo || "").trim().toLowerCase();
  const password = String(req.body.password || "");
  const bloqueo = minutosBloqueo(req, correo);
  if (bloqueo) return respuestaBloqueo(res, bloqueo);
  const u = await prisma.usuario.findUnique({ where: { correo }, include: CON_ALCANCE });

  // Los invitados no tienen contraseña: entran con código
  if (!u || !u.activo || !u.passwordHash || !(await verificar(password, u.passwordHash))) {
    registrarFallo(req, correo);
    return res.status(401).json({ error: "Correo o contraseña incorrectos" });
  }
  if (u.suspendidoHasta && u.suspendidoHasta > new Date()) {
    const dia = u.suspendidoHasta.toLocaleDateString("es-CO", { day: "numeric", month: "long" });
    return res.status(403).json({ error: `Tu usuario está suspendido. Podrás entrar desde el ${dia}.` });
  }
  if (u.debeCambiarPassword && u.vencimientoPassword < new Date()) {
    return res.status(401).json({ error: "La contraseña temporal venció. Solicite una nueva al administrador" });
  }
  limpiarFallos(correo);
  await abrirSesion(u, res);
});

// POST /api/auth/invitado/codigo  { correo }
// Siempre responde lo mismo, para no revelar qué correos están autorizados.
router.post("/invitado/codigo", async (req, res) => {
  const correo = String(req.body.correo || "").trim().toLowerCase();
  const respuesta = { mensaje: "Te enviamos un código a tu correo. Puede tardar un momento en llegar." };
  const bloqueo = minutosBloqueo(req, correo);
  if (bloqueo) return respuestaBloqueo(res, bloqueo);
  const u = await prisma.usuario.findUnique({ where: { correo } });
  if (!u || !u.activo || u.rol !== "invitado") {
    registrarFallo(req, correo);
    return res.status(403).json({ error: "Correo no autorizado. Contacte al administrador." });
  }

  // Máximo un código por minuto, para que nadie llene el buzón del invitado
  const ultimo = await prisma.codigoIngreso.findFirst({ where: { usuarioId: u.id }, orderBy: { creadoEn: "desc" } });
  if (ultimo && Date.now() - ultimo.creadoEn < ESPERA_REENVIO * 1000) return res.json(respuesta);

  const codigo = generarCodigo();
  await prisma.$transaction([
    // Solo vale el último código
    prisma.codigoIngreso.updateMany({ where: { usuarioId: u.id, usado: false }, data: { usado: true } }),
    prisma.codigoIngreso.create({
      data: {
        usuarioId: u.id,
        codigoHash: await cifrarCodigo(codigo),
        expira: new Date(Date.now() + MINUTOS_CODIGO * 60 * 1000),
      },
    }),
  ]);

  const nombre = escaparHtml(u.nombre);
  try {
    await enviarCorreo({
      para: u.correo,
      asunto: "Tu código de ingreso a ITOM",
      texto: `Hola, ${u.nombre}.\n\nTu código para entrar a ITOM es ${codigo}. Vence en ${MINUTOS_CODIGO} minutos.\n\nSi no lo pediste, ignora este correo.`,
      html: `<p>Hola, ${nombre}.</p><p>Tu código para entrar a ITOM es:</p>
        <p style="font-size:28px;font-weight:bold;letter-spacing:6px">${codigo}</p>
        <p>Vence en ${MINUTOS_CODIGO} minutos. Si no lo pediste, ignora este correo.</p>`,
    });
  } catch (e) {
    console.error("No se pudo enviar el correo:", e.message);
    return res.status(503).json({ error: "No se pudo enviar el correo. Intenta de nuevo en unos minutos." });
  }
  res.json(respuesta);
});

// POST /api/auth/invitado/ingresar  { correo, codigo }
router.post("/invitado/ingresar", async (req, res) => {
  const correo = String(req.body.correo || "").trim().toLowerCase();
  const codigo = String(req.body.codigo || "").trim();
  const invalido = { error: "El código no es válido o ya venció. Pide uno nuevo." };
  const bloqueo = minutosBloqueo(req, correo);
  if (bloqueo) return respuestaBloqueo(res, bloqueo);

  const u = await prisma.usuario.findUnique({ where: { correo }, include: CON_ALCANCE });
  if (!u || !u.activo || u.rol !== "invitado") {
    registrarFallo(req, correo);
    return res.status(401).json(invalido);
  }

  const c = await prisma.codigoIngreso.findFirst({
    where: { usuarioId: u.id, usado: false, expira: { gt: new Date() } },
    orderBy: { creadoEn: "desc" },
  });
  if (!c) {
    registrarFallo(req, correo);
    return res.status(401).json(invalido);
  }

  if (!/^\d{6}$/.test(codigo) || !(await verificarCodigo(codigo, c.codigoHash))) {
    registrarFallo(req, correo);
    const intentos = c.intentos + 1;
    // Al quinto intento fallido el código deja de servir
    await prisma.codigoIngreso.update({ where: { id: c.id }, data: { intentos, usado: intentos >= MAX_INTENTOS } });
    return res.status(401).json(
      intentos >= MAX_INTENTOS
        ? { error: "Demasiados intentos. Pide un código nuevo." }
        : { error: `Código incorrecto. Te quedan ${MAX_INTENTOS - intentos} intento(s).` }
    );
  }

  await prisma.codigoIngreso.update({ where: { id: c.id }, data: { usado: true } });
  limpiarFallos(correo);
  await abrirSesion(u, res);
});

router.post("/cambiar-password", requiereSesion, async (req, res) => {
  const actual = String(req.body.actual || "");
  const nueva = String(req.body.nueva || "");
  const u = await prisma.usuario.findUnique({ where: { id: req.usuario.sub } });

  const bloqueo = minutosBloqueo(req, `id:${req.usuario.sub}`);
  if (bloqueo) return respuestaBloqueo(res, bloqueo);
  if (!u || !u.passwordHash || !(await verificar(actual, u.passwordHash))) {
    registrarFallo(req, `id:${req.usuario.sub}`);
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