import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { generarTemporal, cifrar, vencimientoTemporal } from "../lib/password.js";

const [correo, nombre, cargo] = process.argv.slice(2);
if (!correo || !nombre || !cargo) {
  console.log('Uso: node src/scripts/crear-admin.js <correo> "<nombre>" "<cargo>"');
  process.exit(1);
}

const prisma = new PrismaClient();
const temporal = generarTemporal();

const usuario = await prisma.usuario.create({
  data: {
    correo: correo.toLowerCase(),
    nombre,
    cargo,
    rol: "gestor",
    esAdmin: true,
    nacional: true,
    passwordHash: await cifrar(temporal),
    debeCambiarPassword: true,
    vencimientoPassword: vencimientoTemporal(),
  },
});

console.log(`Usuario creado: ${usuario.correo}`);
console.log(`Contraseña temporal (vence en 48 horas): ${temporal}`);
await prisma.$disconnect();