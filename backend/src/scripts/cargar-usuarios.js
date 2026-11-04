// Crea en ITOM los usuarios de datos-reales/usuarios.csv.
// Uso:
//   npm run cargar-usuarios              → simulacro: muestra qué haría, sin guardar nada
//   npm run cargar-usuarios -- --guardar → crea los usuarios de verdad
// Los usuarios quedan SIN contraseña: nadie puede entrar hasta que el administrador
// le restablezca la contraseña desde ITOM. Los correos que ya existen se saltan.
import "dotenv/config";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
 
// ---------- 1. Leer el archivo ----------
const ARCHIVO = fileURLToPath(new URL("../../../datos-reales/usuarios.csv", import.meta.url));
const GUARDAR = process.argv.includes("--guardar");
 
const texto = readFileSync(ARCHIVO, "utf8").replace(/^﻿/, ""); // quita la marca BOM que a veces deja Excel
const lineas = texto.split(/\r?\n/).filter((l) => l.trim() !== "");
const separador = lineas[0].includes(";") ? ";" : ","; // Excel en español guarda con ;
const columnas = lineas[0].split(separador).map((c) => c.trim());
 
// Cada línea se vuelve un objeto: { correo: "...", nombre: "...", ... }
const filas = lineas.slice(1).map((linea) => {
  const valores = linea.split(separador);
  return Object.fromEntries(columnas.map((col, i) => [col, (valores[i] ?? "").trim()]));
});
 
// ---------- 2. Revisar y crear cada persona ----------
const prisma = new PrismaClient();
const ROLES = ["gestor", "analista", "coordinador", "subgerencia"];
const resumen = { creados: 0, existentes: 0, errores: 0 };
 
for (const [i, f] of filas.entries()) {
  const numero = i + 2; // +2 porque la fila 1 son los títulos
  const correo = f.correo.toLowerCase();
  const regionales = f.regionales.split(" ").filter(Boolean);
 
  // Validaciones: si algo está mal, se reporta y se sigue con la siguiente fila
  if (!correo.includes("@") || !f.nombre || !f.cargo || !ROLES.includes(f.rol)) {
    console.log(`✗ Fila ${numero}: faltan datos o el rol no es válido (${f.rol})`);
    resumen.errores++;
    continue;
  }
  if (await prisma.usuario.findUnique({ where: { correo } })) {
    console.log(`= Fila ${numero}: ${correo} ya existe, se salta`);
    resumen.existentes++;
    continue;
  }
  const encontradas = await prisma.regional.findMany({ where: { abreviacion: { in: regionales } } });
  if (encontradas.length !== regionales.length) {
    console.log(`✗ Fila ${numero}: alguna regional no existe (${f.regionales})`);
    resumen.errores++;
    continue;
  }
 
  console.log(`+ Fila ${numero}: ${f.nombre} · ${f.rol} · ${f.regionales || f.zona || "Nacional"}`);
  resumen.creados++;
  if (!GUARDAR) continue; // en simulacro no se guarda
 
  await prisma.usuario.create({
    data: {
      correo,
      nombre: f.nombre,
      cargo: f.cargo,
      celular: f.celular || null,
      rol: f.rol,
      nacional: f.rol === "gestor",
      passwordHash: null, // sin contraseña: no puede entrar todavía
      ...(f.zona && { zona: { connect: { nombre: f.zona } } }),
      regionales: { create: encontradas.map((r) => ({ regionalId: r.id })) },
    },
  });
}
 
// ---------- 3. Resumen ----------
console.log("");
console.log(GUARDAR ? "Usuarios creados:" : "SIMULACRO (no se guardó nada). Se crearían:", resumen.creados);
console.log("Ya existían:", resumen.existentes, "· Con errores:", resumen.errores);
if (!GUARDAR) console.log("Si todo está bien, ejecuta: npm run cargar-usuarios -- --guardar");
await prisma.$disconnect();
 