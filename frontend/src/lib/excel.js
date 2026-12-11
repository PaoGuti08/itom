import { readSheet } from "read-excel-file/browser";
import writeExcelFile from "write-excel-file/browser";

// Encabezados fijos de la plantilla y el nombre que usa el backend
export const COLUMNAS = {
  "REGIONAL": "regional",
  "GUIA": "guia",
  "FECHA DE DESPACHO": "fecha",
  "TIPO DE ACTIVO": "tipo",
  "MODELO": "modelo",
  "SERIAL": "serial",
};

// "Guía " -> "GUIA": así no importan tildes, mayúsculas ni espacios de sobra
function normalizar(valor) {
  return String(valor ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "")
    .toUpperCase().trim().replace(/\s+/g, " ");
}

// Convierte una celda a texto. Las fechas de Excel llegan como Date.
// Con conHora se conserva la hora (AAAA-MM-DDTHH:MM:SS), como en el reporte de la mesa de ayuda.
function celda(valor, conHora = false) {
  if (valor instanceof Date) return valor.toISOString().slice(0, conHora ? 19 : 10);
  return valor == null ? "" : String(valor).trim();
}

// ---------- CSV ----------
// Algunas descargas (por ejemplo TiendasSAP) llegan como .csv separado por punto y coma
// y con tildes en formato de Windows (latin1).

// Las tildes: se intenta UTF-8 y, si no es, se lee como Windows (latin1)
async function textoDe(archivo) {
  const bytes = await archivo.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

// Convierte el texto en filas y celdas. El separador (; o ,) se toma de la primera línea.
// Respeta las comillas: "CL 10, LOCAL 2" es una sola celda.
function filasCsv(texto) {
  texto = texto.replace(/^\uFEFF/, ""); // marca que deja Excel al inicio de algunos CSV
  const primera = texto.slice(0, texto.indexOf("\n") + 1 || undefined);
  const sep = (primera.match(/;/g) ?? []).length >= (primera.match(/,/g) ?? []).length ? ";" : ",";
  const filas = [];
  let fila = [];
  let celda = "";
  let comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (comillas) {
      if (c === '"' && texto[i + 1] === '"') { celda += '"'; i++; }
      else if (c === '"') comillas = false;
      else celda += c;
    } else if (c === '"') comillas = true;
    else if (c === sep) { fila.push(celda); celda = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && texto[i + 1] === "\n") i++;
      fila.push(celda); filas.push(fila); fila = []; celda = "";
    } else celda += c;
  }
  if (celda !== "" || fila.length) { fila.push(celda); filas.push(fila); }
  return filas;
}

// Lee la primera hoja del archivo (.xlsx o .csv) y devuelve una fila por cada fila.
// columnas dice qué encabezados buscar y cómo se llaman para el backend
// (si no se indica, usa las de la plantilla de despachos).
// Solo se devuelven esas columnas: las demás no salen del computador.
// Lanza un error si falta alguna de esas columnas, salvo las que vengan en opcionales.
export async function leerExcel(archivo, columnas = COLUMNAS, { opcionales = [], conHora = false } = {}) {
  const esCsv = /\.csv$/i.test(archivo.name);
  const hoja = esCsv ? filasCsv(await textoDe(archivo)) : await readSheet(archivo);
  if (hoja.length < 2) throw new Error("El archivo no tiene filas debajo de los encabezados");

  const encabezados = hoja[0].map(normalizar);
  const faltan = Object.keys(columnas).filter((c) => !encabezados.includes(c) && !opcionales.includes(c));
  if (faltan.length) throw new Error(`Faltan las columnas: ${faltan.join(", ")}`);

  const filas = [];
  hoja.slice(1).forEach((fila, i) => {
    if (fila.every((v) => v == null || String(v).trim() === "")) return; // fila vacía
    const datos = { fila: i + 2 };
    encabezados.forEach((nombre, col) => {
      if (columnas[nombre]) datos[columnas[nombre]] = celda(fila[col], conHora);
    });
    filas.push(datos);
  });
  return filas;
}

// ---------- Exportar ----------

// Prepara un valor para Excel. Las fechas se guardan con la hora local de Colombia
// (Excel no maneja zonas horarias).
function celdaExcel(valor) {
  if (valor == null || valor === "") return null;
  if (valor instanceof Date) {
    const local = new Date(valor.getTime() - valor.getTimezoneOffset() * 60000);
    return { value: local, format: "dd/mm/yyyy hh:mm" };
  }
  if (typeof valor === "number") return { value: valor };
  return { value: String(valor), type: String };
}

// Descarga un archivo .xlsx con una o varias hojas.
// hojas: [{ nombre, columnas: [{ titulo, ancho, valor: (fila) => dato }], filas }]
export async function descargarExcel(nombreArchivo, hojas) {
  await writeExcelFile(
    hojas.map((h) => ({
      sheet: h.nombre.slice(0, 31), // Excel no admite nombres de hoja más largos
      data: [
        h.columnas.map((c) => ({ value: c.titulo, fontWeight: "bold", backgroundColor: "#E8ECF4" })),
        ...h.filas.map((f) => h.columnas.map((c) => celdaExcel(c.valor(f)))),
      ],
      columns: h.columnas.map((c) => ({ width: c.ancho ?? 16 })),
      stickyRowsCount: 1,
    })),
  ).toFile(nombreArchivo);
}