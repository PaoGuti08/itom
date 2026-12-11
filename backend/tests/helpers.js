// Prepara una base de datos de pruebas desde cero y deja listos la app y un usuario por rol.
// Uso: en backend/.env, TEST_DATABASE_URL apunta a una base vacía SOLO para pruebas (se borra en cada ejecución).
import "dotenv/config";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";

if (!process.env.TEST_DATABASE_URL) {
  throw new Error("Defina TEST_DATABASE_URL en backend/.env (una base solo para pruebas: se borra en cada ejecución)");
}
if (process.env.TEST_DATABASE_URL === process.env.DATABASE_URL) {
  throw new Error("TEST_DATABASE_URL no puede ser la misma base de DATABASE_URL");
}
// Protección extra: el nombre de la base de pruebas debe decir "prueba" o "test"
const NOMBRE_BASE = new URL(process.env.TEST_DATABASE_URL).pathname.slice(1);
if (!/prueba|test/i.test(NOMBRE_BASE)) {
  throw new Error(`La base de pruebas "${NOMBRE_BASE}" debe llevar "prueba" o "test" en el nombre`);
}
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.JWT_SECRET ||= "secreto-de-pruebas";
process.env.SMTP_HOST ||= "localhost";
process.env.SMTP_PORT ||= "1025";
// Las actas en PDF de las pruebas van a una carpeta temporal, nunca a la de ITOM
process.env.ARCHIVOS_DIR = mkdtempSync(path.join(tmpdir(), "itom-pruebas-"));

const BACKEND = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const CLAVE = "PruebaITOM2026!";
export const DOMINIO = "superm.example";

const { default: request } = await import("supertest");
const { default: app } = await import("../src/app.js");
const { prisma } = await import("../src/lib/prisma.js");
const { cifrar } = await import("../src/lib/password.js");
export { request, app, prisma };

const ejecutar = (args) => execFileSync(process.execPath, args, { cwd: BACKEND, env: process.env, stdio: "pipe" });
const npx = (args) => execFileSync("npx", args, { cwd: BACKEND, env: process.env, stdio: "pipe", shell: process.platform === "win32" });

// Un usuario ficticio por rol. Las regionales y zonas son las del seed.
export const USUARIOS = {
  admin: { nombre: "Admin Pruebas", rol: "gestor", esAdmin: true, nacional: true },
  gestor: { nombre: "Gestor Pruebas", rol: "gestor", nacional: true },
  subgerencia: { nombre: "Subgerente Pruebas", rol: "subgerencia", zona: "Zona 1" },
  coordinador: { nombre: "Coordinador Pruebas", rol: "coordinador", regionales: ["ATN", "ATS"] },
  analista: { nombre: "Analista Pruebas", rol: "analista", regionales: ["ATN"] },
  analistaBos: { nombre: "Analista BOS", rol: "analista", regionales: ["BOS"] },
  colaboracion: { nombre: "Colaboración Pruebas", rol: "colaboracion_ti", nacional: true },
  invitado: { nombre: "Invitado Pruebas", rol: "invitado", nacional: true },
};
export const correoDe = (clave) => `${clave.toLowerCase()}@${DOMINIO}`;

// Aplica las migraciones pendientes, vacía las tablas de la base de PRUEBAS y carga los datos ficticios del repositorio
export async function prepararBase() {
  npx(["prisma", "migrate", "deploy"]);
  const tablas = await prisma.$queryRaw`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tablas.map((t) => `"${t.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`);
  ejecutar(["prisma/seed.js"]);
  const hash = await cifrar(CLAVE);
  for (const [clave, u] of Object.entries(USUARIOS)) {
    const zona = u.zona ? await prisma.zona.findUnique({ where: { nombre: u.zona } }) : null;
    const regionales = u.regionales
      ? await prisma.regional.findMany({ where: { abreviacion: { in: u.regionales } }, select: { id: true } })
      : [];
    await prisma.usuario.create({
      data: {
        correo: correoDe(clave), nombre: u.nombre, cargo: "Cargo de prueba", rol: u.rol,
        esAdmin: Boolean(u.esAdmin), nacional: Boolean(u.nacional), zonaId: zona?.id ?? null,
        passwordHash: u.rol === "invitado" ? null : hash,
        debeCambiarPassword: false,
        regionales: { create: regionales.map((r) => ({ regionalId: r.id })) },
      },
    });
  }
  ejecutar(["prisma/datos-prueba.js"]);
  ejecutar(["prisma/cargos-y-gamas.js"]);
}

// Token de un usuario de prueba (se guarda para no iniciar sesión en cada prueba)
const tokens = new Map();
export async function token(clave) {
  if (!tokens.has(clave)) {
    const res = await request(app).post("/api/auth/login").send({ correo: correoDe(clave), password: CLAVE });
    if (res.status !== 200) throw new Error(`No pudo iniciar sesión ${clave}: ${res.status} ${JSON.stringify(res.body)}`);
    tokens.set(clave, res.body.token);
  }
  return tokens.get(clave);
}

// Atajos para llamar la API con la sesión de un rol
export const api = {
  get: async (clave, url) => request(app).get(url).set("Authorization", `Bearer ${await token(clave)}`),
  post: async (clave, url, body = {}) => request(app).post(url).set("Authorization", `Bearer ${await token(clave)}`).send(body),
  put: async (clave, url, body = {}) => request(app).put(url).set("Authorization", `Bearer ${await token(clave)}`).send(body),
  patch: async (clave, url, body = {}) => request(app).patch(url).set("Authorization", `Bearer ${await token(clave)}`).send(body),
  delete: async (clave, url) => request(app).delete(url).set("Authorization", `Bearer ${await token(clave)}`),
};

export async function cerrar() {
  await prisma.$disconnect();
}
