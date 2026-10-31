import nodemailer from "nodemailer";

// Servidor de correo. En pruebas es MailDev (localhost:1025, sin usuario ni contraseña).
// Los datos van en el .env, nunca en el código.
const transporte = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT || 587),
  secure: Number(process.env.SMTP_PORT) === 465,
  ...(process.env.SMTP_USER && {
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  }),
});

export async function enviarCorreo({ para, asunto, texto, html }) {
  await transporte.sendMail({ from: process.env.SMTP_FROM, to: para, subject: asunto, text: texto, html });
}