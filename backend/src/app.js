// La aplicación Express (rutas y middlewares), sin abrir el puerto.
// server.js la pone a escuchar; las pruebas (tests/) la usan directamente con supertest.
import express from "express";
import { existsSync } from "node:fs";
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
import consultaTiendasRouter from "./routes/consultaTiendas.js";
import celularesRouter from "./routes/celulares.js";
import renovacionRouter from "./routes/renovacion.js";
import indicadoresRouter from "./routes/indicadores.js";
import conectividadRouter from "./routes/conectividad.js";
import comprasRouter from "./routes/compras.js";
import informesRouter from "./routes/informes.js";
import backlogRouter from "./routes/backlog.js";
import intuneRouter from "./routes/intune.js";

const CERT = process.env.HTTPS_CERT;
// Si ITOM queda detrás de otro servidor que pone el HTTPS (IIS, nginx...), se indica con HTTPS_POR_PROXY=si
const POR_PROXY = process.env.HTTPS_POR_PROXY === "si";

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

app.use("/api/backlog/cortes", express.json({ limit: "10mb" })); // el reporte de la mesa de ayuda puede traer miles de casos
app.use("/api/intune", express.json({ limit: "10mb" })); // la exportación de Intune trae miles de equipos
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
app.use("/api/renovacion", renovacionRouter);
app.use("/api/indicadores", indicadoresRouter);
app.use("/api/conectividad", conectividadRouter);
app.use("/api/compras", comprasRouter);
app.use("/api/informes", informesRouter);
app.use("/api/backlog", backlogRouter);
app.use("/api/intune", intuneRouter);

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
    error: err.type === "entity.too.large" ? "El archivo supera el tamaño máximo permitido"
      : status < 500 ? "Solicitud inválida" : "Error interno del servidor",
  });
});


export default app;
