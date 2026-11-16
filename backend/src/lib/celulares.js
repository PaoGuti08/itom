// Reglas de la solicitud de celulares: tipos, soportes del ticket, diagnósticos y validación.
// Las pantallas usan estas mismas listas (llegan por /api/celulares/catalogo), así que se cambian solo aquí.

export const TIPOS = {
  ingreso: "Ingreso",
  reemplazo: "Reemplazo",
  renovacion: "Renovación",
  encargo_ascenso: "Encargo/Ascenso",
  hurto_perdida: "Hurto/Pérdida",
  cambio_jd: "Cambio de herramientas JD",
};

export const ACTIVACIONES = { nueva: "Nueva", reposicion: "Reposición" };

// Tipos que reemplazan un equipo: piden los datos del celular anterior
export const CON_EQUIPO_ANTERIOR = ["reemplazo", "renovacion", "hurto_perdida"];

// Soportes que debe tener el ticket de Aranda. Los "opcional" no impiden enviar.
const S = {
  correo_da: "El correo del usuario está activo en DA",
  solicitud_th: "Solicitud de Talento Humano Regional",
  job_description: "Job Description del cargo",
  solicitud_usuario: "Solicitud del usuario",
  ok_dr: "Aprobación (OK) del Director Regional, Gerente Administrativo Regional o Nacional",
  ubicacion_anteriores: "Ubicación de las herramientas del usuario anterior",
  fechas_encargo: "Fechas del encargo o del período de prueba",
  soporte_fabricante: "Soporte del fabricante con su ticket: la reparación no procede",
  foto_dano: "Evidencia visual del daño (foto o video)",
  foto_serial: "Evidencia visual del serial (foto o video)",
  fiscalia: "Formato Único de Noticia Criminal (FUNC), con el serial o IMEI en el relato de los hechos",
  notificacion_th_nacional: "Notificación de Talento Humano Nacional",
};
const item = (clave, opcional = false) => ({ clave, texto: S[clave], opcional });

// Lista de soportes según el tipo (y la garantía, en renovación)
export function soportesDe(tipo, garantiaVigente) {
  const base = [item("correo_da")];
  switch (tipo) {
    case "ingreso":
      return [...base, item("solicitud_th"), item("ok_dr")];
    case "reemplazo":
      return [...base, item("solicitud_th"), item("ok_dr"), item("ubicacion_anteriores")];
    case "encargo_ascenso":
      return [...base, item("solicitud_th"), item("fechas_encargo"), item("ok_dr")];
    case "cambio_jd":
      return [...base, item("notificacion_th_nacional"), item("job_description")];
    case "renovacion":
      return garantiaVigente
        ? [...base, item("solicitud_usuario"), item("ok_dr"), item("foto_dano"), item("foto_serial"), item("soporte_fabricante")]
        : [...base, item("solicitud_usuario"), item("ok_dr"), item("foto_dano"), item("foto_serial")];
    case "hurto_perdida":
      return [...base, item("solicitud_usuario"), item("ok_dr"), item("fiscalia")];
    default:
      return base;
  }
}

// Lo que revisa la gestora (las columnas verdes de su Excel), según el tipo.
// "solicitud" es la Solicitud TH, o la Solicitud de usuario en renovación y hurto/pérdida.
const V = {
  correo_da: "Correo activo en DA",
  solicitud: "Solicitud TH",
  ok_dr: "Aprobación (OK) del Director Regional, Gerente Administrativo Regional o Nacional",
  foto: "Evidencia visual (foto o video)",
  fiscalia: "Formato Único de Noticia Criminal (FUNC) con serial o IMEI en el relato",
};
export function verificacionesDe(tipo) {
  const claves = ["correo_da", "solicitud"];
  if (tipo !== "cambio_jd") claves.push("ok_dr");
  if (tipo === "renovacion") claves.push("foto");
  if (tipo === "hurto_perdida") claves.push("fiscalia");
  const deUsuario = ["renovacion", "hurto_perdida"].includes(tipo);
  return claves.map((clave) => ({ clave, texto: clave === "solicitud" && deUsuario ? "Solicitud de usuario" : V[clave] }));
}

// Gama del celular según el nivel del cargo (matriz de asignación de gamas por perfil)
export const GAMAS = { premium: "Premium", alta: "Alta", media_alta: "Media alta", media: "Media", baja: "Baja" };

// Gama que sugiere ITOM por cómo empieza el cargo. El orden importa: "Gerente de categoría" va antes que "Gerente".
// Lo que no empieza por ninguno (Analista, Asistente, Auxiliar, Técnico, Conductor, tienda...) es gama baja.
const GAMA_POR_CARGO = [
  ["premium", ["PRESIDENTE", "VICEPRESIDENTE", "CHIEF", "COMEX"]],
  ["alta", ["DIRECTOR", "GERENTE DE CATEGORIA", "GESTOR DE CONTENIDO"]],
  ["media_alta", ["GERENTE", "SUBGERENTE"]],
  ["media", [
    "ARQUITECTO", "COORDINADOR", "AUDITOR", "BUSINESS PARTNER", "OFICIAL DE CUMPLIMIENTO", "COMMUNITY MANAGER",
    "CONSEJERO", "DBA", "ESPECIALISTA", "GESTOR", "JEFE", "LIDER", "RADICADOR", "SUPERVISOR",
  ]],
];
export function gamaSugerida(cargo) {
  const t = String(cargo ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toUpperCase().replace(/\s+/g, " ").trim();
  for (const [gama, inicios] of GAMA_POR_CARGO) {
    if (inicios.some((i) => t === i || t.startsWith(`${i} `))) return gama;
  }
  return "baja";
}

export const MOTIVOS_DENEGACION = [
  "Correo no activo en DA",
  "Faltan soportes en el ticket",
  "Ticket incorrecto",
  "El usuario ya tiene celular",
  "Otro",
];

// Diagnósticos de celular, agrupados (ordenados por tema)
export const DIAGNOSTICOS = [
  { grupo: "Sin falla", opciones: ["Operativo o funcional"] },
  { grupo: "Batería y carga", opciones: ["No enciende", "No carga", "Carga intermitente", "Calentamiento durante la carga", "Batería se descarga rápido", "Indicador de batería incorrecto", "Puerto de carga suelto o dañado"] },
  { grupo: "Pantalla", opciones: ["Pantalla sin imagen", "Pantalla negra pero el equipo vibra o enciende", "Táctil no responde", "Táctil responde de forma errática", "Zonas de la pantalla sin respuesta", "Pantalla con manchas o líneas", "Brillo defectuoso", "Parpadeos", "Vidrio roto o fisurado"] },
  { grupo: "Audio y llamadas", opciones: ["No se escucha audio", "Altavoz bajo o distorsionado", "Sin sonido en auricular interno", "Micrófono no capta voz", "Eco en llamadas", "Ruido en la comunicación", "No realiza ni recibe llamadas", "Se escuchan cortes durante la llamada", "Se pierde la llamada sin motivo", "No funciona el buzón de voz"] },
  { grupo: "Cámara", opciones: ["Cámara no abre", "Cámara se cierra sola", "Imagen borrosa", "Autoenfoque no funciona", "Cámara frontal o trasera no detectada", "Manchas en la imagen"] },
  { grupo: "Conectividad", opciones: ["No conecta a Wi-Fi", "Wi-Fi se desconecta solo", "No hay señal de datos móviles", "Señal intermitente", "Bluetooth no empareja", "GPS no funciona correctamente", "No reconoce SIM", "Problemas de APN", "Equipo no homologado en la red"] },
  { grupo: "Botones, puertos y sensores", opciones: ["Botón de encendido no responde", "Botones de volumen fallan", "Puerto USB o puerto SIM dañado", "Error frecuente de accesorio no permitido", "Sensor de proximidad no funciona", "Sensor de huella no detecta", "Reconocimiento facial falla"] },
  { grupo: "Sistema y aplicaciones", opciones: ["Equipo lento", "Congelamientos frecuentes", "Cierre inesperado de aplicaciones", "Reinicios espontáneos", "Sistema operativo corrupto", "Espacio de almacenamiento insuficiente", "Apps no abren", "Error frecuente en aplicaciones", "Virus o aplicaciones sospechosas", "Fallos tras una actualización del sistema", "Notificaciones no funcionan"] },
  { grupo: "Daño físico", opciones: ["Carcasa rota o golpeada", "Conector flojo", "Humedad o corrosión", "Filtración de líquido"] },
  { grupo: "Bloqueos", opciones: ["Equipo bloqueado por patrón o PIN desconocido", "Cuenta Google o Apple bloqueada", "Bloqueo por MDM", "Celular bloqueado por IMEI", "Bloqueo solicitado por el área de seguridad"] },
  { grupo: "Hurto o pérdida", opciones: ["Reporte de hurto", "Reporte de pérdida", "Equipo no recuperado tras incidente"] },
];
const TODOS_LOS_DIAGNOSTICOS = new Set(DIAGNOSTICOS.flatMap((g) => g.opciones));

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const vacio = (v) => v === null || v === undefined || String(v).trim() === "";

// Qué le falta a una solicitud para poder enviarse. Lista vacía = está completa.
export function faltantes(s) {
  const f = [];
  if (!s.regionalId) f.push("Regional");
  if (vacio(s.usuarioCorreo)) f.push("Usuario");
  else if (!CORREO.test(s.usuarioCorreo)) f.push("Usuario (debe ser un correo)");
  if (s.esCelularArea && vacio(s.areaNombre)) f.push("Nombre del área");
  if (vacio(s.cargo)) f.push("Cargo");
  if (vacio(s.ticket)) f.push("Ticket");
  if (!s.tipo) f.push("Tipo de solicitud");
  if (s.activaSim) {
    if (!s.tipoActivacion) f.push("Tipo de activación");
    if (!/^\d{5,12}$/.test(s.cedula || "")) f.push("Cédula (solo números)");
    if (!/^\d{18,20}F?$/i.test(s.iccid || "")) f.push("ICCID (18 a 20 dígitos)");
  }
  if (CON_EQUIPO_ANTERIOR.includes(s.tipo)) {
    if (vacio(s.modeloAnterior)) f.push("Modelo del equipo anterior");
    if (vacio(s.serialAnterior)) f.push("Serial del equipo anterior");
    if (!/^\d{15}$/.test(s.imeiAnterior || "")) f.push("IMEI del equipo anterior (15 dígitos)");
    if (vacio(s.responsableAnterior) || !CORREO.test(s.responsableAnterior)) f.push("Responsable anterior (correo)");
    if (!TODOS_LOS_DIAGNOSTICOS.has(s.diagnostico)) f.push("Diagnóstico");
    if (s.tipo === "renovacion" && s.garantiaVigente === null) f.push("¿Tiene garantía vigente?");
  }
  if (s.tipo) {
    const marcados = new Set(s.soportes || []);
    const sinMarcar = soportesDe(s.tipo, s.garantiaVigente).filter((x) => !x.opcional && !marcados.has(x.clave));
    if (sinMarcar.length) f.push(`Soportes del ticket (${sinMarcar.length} sin marcar)`);
  }
  return f;
}

// Nombre del lote: "Solicitud de celulares 16NOV2026"
const MESES = ["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"];
export function hoyColombia() {
  return new Date(`${new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" })}T00:00:00Z`);
}
export function nombreLote(fecha) {
  const d = String(fecha.getUTCDate()).padStart(2, "0");
  return `Solicitud de celulares ${d}${MESES[fecha.getUTCMonth()]}${fecha.getUTCFullYear()}`;
}

// Cierre semanal: lo enviado hasta el domingo 11:59 p. m. entra en la revisión del lunes.
// Devuelve el inicio (lunes 0:00 de Colombia) de la semana actual, en UTC.
export function inicioSemana() {
  const hoy = hoyColombia(); // medianoche de hoy en Colombia, guardada como 0:00 UTC
  const diasDesdeLunes = (hoy.getUTCDay() + 6) % 7;
  return new Date(hoy.getTime() - diasDesdeLunes * 86400000 + 5 * 3600000); // 0:00 Colombia = 5:00 UTC
}

// Cédula enmascarada: ****5678
export const enmascarar = (c) => (c ? `****${String(c).slice(-4)}` : c);