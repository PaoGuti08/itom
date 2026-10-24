import "dotenv/config";
import express from "express";
import { prisma } from "./lib/prisma.js";
import authRouter from "./routes/auth.js";

const app = express();

app.use(express.json());
app.use("/api/auth", authRouter);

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

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`API de ITOM en http://localhost:${PORT}`);
});