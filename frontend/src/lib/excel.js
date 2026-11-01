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
function celda(valor) {
  if (valor instanceof Date) return valor.toISOString().slice(0, 10);
  return valor == null ? "" : String(valor).trim();
}

// Lee la primera hoja del archivo y devuelve una fila por cada fila del Excel.
// columnas dice qué encabezados buscar y cómo se llaman para el backend
// (si no se indica, usa las de la plantilla de despachos).
// Lanza un error si falta alguna de esas columnas.
export async function leerExcel(archivo, columnas = COLUMNAS) {
  const hoja = await readSheet(archivo);
  if (hoja.length < 2) throw new Error("El archivo no tiene filas debajo de los encabezados");

  const encabezados = hoja[0].map(normalizar);
  const faltan = Object.keys(columnas).filter((c) => !encabezados.includes(c));
  if (faltan.length) throw new Error(`Faltan las columnas: ${faltan.join(", ")}`);

  const filas = [];
  hoja.slice(1).forEach((fila, i) => {
    if (fila.every((v) => v == null || String(v).trim() === "")) return; // fila vacía
    const datos = { fila: i + 2 };
    encabezados.forEach((nombre, col) => {
      if (columnas[nombre]) datos[columnas[nombre]] = celda(fila[col]);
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