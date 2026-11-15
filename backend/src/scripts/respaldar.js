// Crea una copia de la base de datos en la carpeta respaldos/ del proyecto.
// Uso: npm run respaldar
import "dotenv/config";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// pg_dump puede no estar en el PATH: en Windows también se busca donde lo instala PostgreSQL
function buscarPgDump() {
  const base = "C:\\Program Files\\PostgreSQL";
  if (process.platform === "win32" && existsSync(base)) {
    const versiones = readdirSync(base).sort((a, b) => Number(b) - Number(a));
    for (const v of versiones) {
      const ruta = join(base, v, "bin", "pg_dump.exe");
      if (existsSync(ruta)) return ruta;
    }
  }
  return "pg_dump";
}

if (!process.env.DATABASE_URL) {
  console.error("Falta DATABASE_URL en el archivo .env");
  process.exit(1);
}

const url = new URL(process.env.DATABASE_URL);
const base = url.pathname.slice(1);
const carpeta = fileURLToPath(new URL("../../../respaldos", import.meta.url));
mkdirSync(carpeta, { recursive: true });

const fecha = new Date().toLocaleString("sv-SE", { hour12: false }).replace(/[-: ]/g, (c) => (c === " " ? "_" : ""));
const archivo = join(carpeta, `${base}_${fecha}.dump`);

const r = spawnSync(
  buscarPgDump(),
  ["-h", url.hostname, "-p", url.port || "5432", "-U", decodeURIComponent(url.username), "-d", base, "-F", "c", "-f", archivo],
  { stdio: "inherit", env: { ...process.env, PGPASSWORD: decodeURIComponent(url.password) } }
);

if (r.error || r.status !== 0) {
  console.error("No se pudo crear el respaldo.", r.error?.message ?? "");
  process.exit(1);
}
console.log(`Respaldo creado: ${archivo}`);
