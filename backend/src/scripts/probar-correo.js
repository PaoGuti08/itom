// Prueba la configuración de correo del .env enviando un mensaje.
// Uso: npm run probar-correo -- destinatario@empresa.com
import "dotenv/config";
import { enviarCorreo, verificarCorreo } from "../lib/correo.js";

const para = process.argv[2];
if (!para) {
  console.error("Uso: npm run probar-correo -- destinatario@empresa.com");
  process.exit(1);
}

try {
  await verificarCorreo();
  console.log(`Conexión correcta con ${process.env.SMTP_HOST}:${process.env.SMTP_PORT}`);
  await enviarCorreo({
    para,
    asunto: "Prueba de correo de ITOM",
    texto: "Si recibiste este mensaje, ITOM ya puede enviar correos.",
  });
  console.log(`Correo de prueba enviado a ${para}`);
} catch (e) {
  console.error("No se pudo enviar el correo:", e.message);
  process.exit(1);
}
