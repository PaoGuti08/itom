import { readSheet } from "read-excel-file/browser";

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
// columnas dice qué encabezados buscar y cómo se llaman para el backend.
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