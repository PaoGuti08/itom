import bcrypt from "bcryptjs";
import { randomInt } from "node:crypto";

// Sin letras ni números que se confundan (I, l, O, 0, 1)
const MAYUS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const MINUS = "abcdefghijkmnpqrstuvwxyz";
const NUMS = "23456789";
const TODOS = MAYUS + MINUS + NUMS;

// Contraseña temporal aleatoria de 10 caracteres
export function generarTemporal(largo = 10) {
  const elegir = (s) => s[randomInt(s.length)];
  const chars = [elegir(MAYUS), elegir(MINUS), elegir(NUMS)];
  while (chars.length < largo) chars.push(elegir(TODOS));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

// Política: mínimo 8 caracteres, una mayúscula y un número
export function cumplePolitica(pw) {
  return pw.length >= 8 && /[A-Z]/.test(pw) && /[0-9]/.test(pw);
}

export const cifrar = (pw) => bcrypt.hash(pw, 10);
export const verificar = (pw, hash) => bcrypt.compare(pw, hash);

export function vencimientoTemporal(horas = 48) {
  return new Date(Date.now() + horas * 60 * 60 * 1000);
}