import { randomInt } from "node:crypto";
import bcrypt from "bcryptjs";

export const MINUTOS_CODIGO = 10;
export const MAX_INTENTOS = 5;
export const ESPERA_REENVIO = 60; // segundos entre un código y otro

// Código de 6 dígitos al azar, con ceros a la izquierda si hace falta ("004821")
export const generarCodigo = () => String(randomInt(1000000)).padStart(6, "0");

// Se guarda cifrado, igual que una contraseña
export const cifrarCodigo = (codigo) => bcrypt.hash(codigo, 10);
export const verificarCodigo = (codigo, hash) => bcrypt.compare(codigo, hash);