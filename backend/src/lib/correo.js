import nodemailer from "nodemailer";

// Servidor de correo. En pruebas es MailDev (localhost:1025, sin usuario ni contraseña).
// Los datos van en el .env, nunca en el código.
// Puerto 465: conexión cifrada desde el inicio. Puerto 587: STARTTLS, y se exige el cifrado
// (SMTP_EXIGIR_TLS=si) para que la clave del buzón nunca viaje sin cifrar.
const PUERTO = Number(process.env.SMTP_PORT || 587);
const transporte = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: PUERTO,
  secure: PUERTO === 465,
  requireTLS: process.env.SMTP_EXIGIR_TLS === "si",
  ...(process.env.SMTP_USER && {
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  }),
});

// adjuntos: imágenes o archivos (por ejemplo, la gráfica del informe de POS)
// respondeA: identificador del correo al que este responde, para que Outlook los muestre juntos
// Devuelve el identificador del correo enviado.
export async function enviarCorreo({ para, asunto, texto, html, adjuntos, respondeA }) {
  const info = await transporte.sendMail({
    from: process.env.SMTP_FROM,
    to: para,
    subject: asunto,
    text: texto,
    html,
    ...(adjuntos && { attachments: adjuntos }),
    ...(respondeA && { inReplyTo: respondeA, references: [respondeA] }),
  });
  return info.messageId;
}
// Revisa la conexión con el servidor de correo (lo usa npm run probar-correo)
export const verificarCorreo = () => transporte.verify();
