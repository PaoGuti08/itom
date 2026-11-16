import "dotenv/config";
import express from "express";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:https";
import { fileURLToPath } from "node:url";
import { prisma } from "./lib/prisma.js";
import authRouter from "./routes/auth.js";
import usuariosRouter from "./routes/usuarios.js";
import activosRouter from "./routes/activos.js";
import catalogosRouter from "./routes/catalogos.js";
import despachosRouter from "./routes/despachos.js";
import notificacionesRouter from "./routes/notificaciones.js";
import invitadosRouter from "./routes/invitados.js";
import equipoRouter from "./routes/equipo.js";
import posRouter from "./routes/pos.js";
import tiendasRouter from "./routes/tiendas.js";
import { programarRevisionTemporales } from "./lib/temporales.js";
import consultaTiendasRouter from "./routes/consultaTiendas.js";
import celularesRouter from "./routes/celulares.js";
import { programarRecordatoriosCelulares } from "./lib/recordatoriosCelulares.js";

if (!process.env.JWT_SECRET) {
  console.error("Falta JWT_SECRET en el archivo .env");
  process.exit(1);
}

const HOST = process.env.HOST || "127.0.0.1";
const PORT = process.env.PORT || 3000;
const SOLO_ESTE_PC = ["127.0.0.1", "localhost", "::1"].includes(HOST);
const CERT = process.env.HTTPS_CERT;
const KEY = process.env.HTTPS_KEY;
// Si ITOM queda detrás de otro servidor que pone el HTTPS (IIS, nginx...), se indica con HTTPS_POR_PROXY=si
const POR_PROXY = process.env.HTTPS_POR_PROXY === "si";

// En la red solo se permite con HTTPS: sin él, las contraseñas viajarían legibles
if (!SOLO_ESTE_PC && !(CERT && KEY) && !POR_PROXY) {
  console.error(
    `HOST=${HOST} abre ITOM a la red, pero no hay HTTPS configurado.\n` +
    "Configura HTTPS_CERT y HTTPS_KEY en el .env (o HTTPS_POR_PROXY=si si otro servidor pone el HTTPS)."
  );
  process.exit(1);
}

const app = express();
app.disable("x-powered-by");
// Detrás de un proxy, req.ip debe ser la IP real del usuario (la usa el límite de intentos)
if (POR_PROXY) app.set("trust proxy", 1);

// Cabeceras básicas de seguridad para el navegador
app.use((req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "same-origin",
  });
  if (CERT || POR_PROXY) res.set("Strict-Transport-Security", "max-age=31536000");
  next();
});

app.use(express.json({ limit: "2mb" })); // hasta 2 MB, para importar archivos grandes
app.use("/api/auth", authRouter);
app.use("/api/usuarios", usuariosRouter);
app.use("/api/activos", activosRouter);
app.use("/api/catalogos", catalogosRouter);
app.use("/api/despachos", despachosRouter);
app.use("/api/notificaciones", notificacionesRouter);
app.use("/api/invitados", invitadosRouter);
app.use("/api/equipo", equipoRouter);
app.use("/api/pos", posRouter);
app.use("/api/tiendas", tiendasRouter);
app.use("/api/consulta-tiendas", consultaTiendasRouter);
app.use("/api/celulares", celularesRouter);

// Prueba rápida de que el servidor está vivo
app.get("/api/salud", (req, res) => {
  res.json({ estado: "ok" });
});

// Lista de regionales con sus centros
app.get("/api/regionales", async (req, res) => {
  const regionales = await prisma.regional.findMany({
    orderBy: { codigo: "asc" },
    include: {
      centros: {
        select: { codigo: true, nombre: true, zona: true },
        orderBy: { codigo: "asc" },
      },
    },
  });
  res.json(regionales);
});

// Pantallas de ITOM: el frontend compilado (frontend/dist) lo sirve este mismo servidor.
// Cualquier ruta que no sea de la API devuelve index.html y React Router se encarga.
const DIST = fileURLToPath(new URL("../../frontend/dist", import.meta.url));
if (existsSync(DIST)) {
  app.use(express.static(DIST));
  app.get(/^\/(?!api(?:\/|$)).*/, (req, res) => {
    res.sendFile("index.html", { root: DIST });
  });
}

// Rutas que no existen
app.use((req, res) => {
  res.status(404).json({ error: "Ruta no encontrada" });
});

// Cualquier error no controlado
app.use((err, req, res, next) => {
  console.error(err);
  const status = err.status || 500;
  res.status(status).json({
    error: status < 500 ? "Solicitud inválida" : "Error interno del servidor",
  });
});

// Por defecto solo responde en este PC. Para abrirlo a la red hay que cambiar HOST en el .env,
// y eso solo debe hacerse cuando esté autorizado.
if (CERT && KEY) {
  createServer({ cert: readFileSync(CERT), key: readFileSync(KEY) }, app).listen(PORT, HOST, () => {
    console.log(`ITOM en https://${HOST}:${PORT}`);
  });
} else {
  app.listen(PORT, HOST, () => {
    console.log(`ITOM en http://${HOST}:${PORT}`);
  });
}

// Encargos y contratos de aprendiz que terminaron: al arrancar y cada medianoche
programarRevisionTemporales();

// Recordatorio de las solicitudes de celulares: jueves y viernes a las 8:00 a. m.
programarRecordatoriosCelulares();