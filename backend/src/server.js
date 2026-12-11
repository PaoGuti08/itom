import "dotenv/config";
import { readFileSync } from "node:fs";
import { createServer } from "node:https";
import app from "./app.js";
import { programarRevisionTemporales } from "./lib/temporales.js";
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