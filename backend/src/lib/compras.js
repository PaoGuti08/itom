import { soportesDe, verificacionesDe } from "./celulares.js";

// Corte mensual de las solicitudes de compra (otros activos): entra lo registrado hasta
// el día 15 a las 11:59 p. m. (Colombia); si el 15 cae en fin de semana, hasta el lunes siguiente.
// Los festivos no se tienen en cuenta.
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const COLOMBIA = 5 * 3600000; // Colombia = UTC-5, sin horario de verano

// Cierre del mes (año, mes 0-11): 23:59:59.999 de Colombia del día de corte, en UTC
export function cierreDelMes(anio, mes) {
  const dia15 = new Date(Date.UTC(anio, mes, 15));
  const extra = { 6: 2, 0: 1 }[dia15.getUTCDay()] ?? 0; // sábado → lunes 17; domingo → lunes 16
  return new Date(Date.UTC(anio, mes, 15 + extra + 1) + COLOMBIA - 1);
}

// Corte al que pertenece un instante: el primer cierre igual o posterior
export function corteDe(fecha = new Date()) {
  const local = new Date(fecha.getTime() - COLOMBIA);
  let anio = local.getUTCFullYear();
  let mes = local.getUTCMonth();
  if (fecha > cierreDelMes(anio, mes)) [anio, mes] = mes === 11 ? [anio + 1, 0] : [anio, mes + 1];
  const cierre = cierreDelMes(anio, mes);
  const [pa, pm] = mes === 0 ? [anio - 1, 11] : [anio, mes - 1];
  return { nombre: `Compra de ${MESES[mes]} ${anio}`, inicio: new Date(cierreDelMes(pa, pm).getTime() + 1), cierre };
}


// ---------- Solicitud de compra: igual que la de celulares; solo cambia el tipo de activo ----------
// La renovación por obsolescencia va aparte: solo ticket e información general, sin revisión ni soportes.
export const TIPOS_SOLICITUD = {
  ingreso: "Ingreso",
  reemplazo: "Reemplazo",
  encargo_ascenso: "Encargo/Ascenso",
  hurto_perdida: "Hurto/Pérdida",
  cambio_jd: "Cambio de herramientas JD",
  renovacion_obsolescencia: "Renovación por obsolescencia",
};
// Tipos que reemplazan un equipo: piden el serial del equipo anterior (registrado en ITOM) y su diagnóstico
export const CON_EQUIPO_ANTERIOR = ["reemplazo", "hurto_perdida"];

// Diagnósticos del equipo anterior (equipos de cómputo, POS y periféricos), agrupados por tema
export const DIAGNOSTICOS_EQUIPO = [
  { grupo: "Sin falla", opciones: ["Operativo o funcional"] },
  { grupo: "Encendido y energía", opciones: ["No enciende", "Se apaga solo", "Fuente o cargador dañado", "Batería no carga o dura poco"] },
  { grupo: "Pantalla", opciones: ["Pantalla sin imagen", "Pantalla con manchas o líneas", "Táctil no responde", "Parpadeos", "Pantalla rota"] },
  { grupo: "Rendimiento y sistema", opciones: ["Equipo lento", "Congelamientos frecuentes", "Reinicios espontáneos", "Sistema operativo corrupto", "Disco duro o SSD con falla", "Memoria con falla"] },
  { grupo: "Periféricos y puertos", opciones: ["Teclado o mouse no responde", "Puertos USB dañados", "Puerto de red dañado", "Lector o escáner no lee", "Impresora no imprime", "Cajón monedero no abre"] },
  { grupo: "Red", opciones: ["No conecta a la red", "Wi-Fi se desconecta", "Sin comunicación con el servidor"] },
  { grupo: "Daño físico", opciones: ["Carcasa rota o golpeada", "Humedad o corrosión", "Bisagras dañadas"] },
  { grupo: "Hurto o pérdida", opciones: ["Reporte de hurto", "Reporte de pérdida", "Equipo no recuperado tras incidente"] },
];
const TODOS_LOS_DIAGNOSTICOS = new Set(DIAGNOSTICOS_EQUIPO.flatMap((g) => g.opciones));
export const diagnosticoValido = (d) => TODOS_LOS_DIAGNOSTICOS.has(d);

// Soportes del ticket y checks de la gestora: los mismos de celulares según el tipo.
// Correo DA solo cuando el equipo es para una persona (no para una tienda).
const sinCorreo = (lista, s) => (s.usuarioDestino ? lista : lista.filter((v) => v.clave !== "correo_da"));
export const soportesCompra = (s) => (s.tipo === "renovacion_obsolescencia" ? [] : sinCorreo(soportesDe(s.tipo), s));
export const verificacionesCompra = (s) => (s.tipo === "renovacion_obsolescencia" ? [] : sinCorreo(verificacionesDe(s.tipo), s));
