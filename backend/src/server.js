import "dotenv/config";
import express from "express";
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

if (!process.env.JWT_SECRET) {
  console.error("Falta JWT_SECRET en el archivo .env");
  process.exit(1);
}

const app = express();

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

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`API de ITOM en http://localhost:${PORT}`);
});