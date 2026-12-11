// Arma la matriz de pruebas del trabajo de grado con los resultados de la última ejecución de npm test.
// Uso (en backend): npm test && npm run matriz   → tests/resultados/matriz-de-pruebas.md y .csv
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CARPETA = path.join(path.dirname(fileURLToPath(import.meta.url)), "resultados");
const NOMBRES = {
  1: "Primer incremento: base de datos, reglas de integridad, autenticación y Consultar activo",
  2: "Segundo incremento: activos y movimientos, despachos, POS en falla, Mi equipo e invitados",
  3: "Tercer incremento: informes de POS, maestro de tiendas y preparación para el uso",
  4: "Cuarto incremento: solicitudes de celulares",
  5: "Quinto incremento (entrega final): candidatos a renovación y tablero de indicadores",
  6: "Sexto incremento (entrega final): conectividad, servicios por tienda y casos con ticket",
  7: "Séptimo incremento (entrega final): compras, de la solicitud con ticket a la entrega, con la renovación por obsolescencia",
  8: "Octavo incremento (entrega final): Portal de Informes por período y consolidado de Operaciones TI",
  9: "Noveno incremento (entrega final): backlog de la mesa de ayuda por coordinador y asistente en el Portal de Informes",
  10: "Décimo incremento (entrega final): módulo Backlog con las hojas del libro de la mesa de ayuda y Portal de Ayuda con Tommy",
  11: "Undécimo incremento (entrega final): importación de Intune con conciliación del inventario y actas de entrega en PDF",
};

const incrementos = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
  .map((n) => path.join(CARPETA, `incremento-${n}.json`))
  .filter(existsSync)
  .map((f) => JSON.parse(readFileSync(f, "utf8")));
if (!incrementos.length) {
  console.error("No hay resultados: ejecute primero npm test");
  process.exit(1);
}

const celda = (t) => String(t ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
let md = "# Matriz de pruebas de ITOM\n\n";
md += "| Incremento | Casos | Pasaron | Fallaron |\n|---|---|---|---|\n";
for (const i of incrementos) {
  const ok = i.casos.filter((c) => c.estado === "Pasó").length;
  md += `| ${i.incremento} | ${i.casos.length} | ${ok} | ${i.casos.length - ok} |\n`;
}
const total = incrementos.flatMap((i) => i.casos);
md += `| **Total** | **${total.length}** | **${total.filter((c) => c.estado === "Pasó").length}** | **${total.filter((c) => c.estado !== "Pasó").length}** |\n\n`;

const csv = [["Incremento", "ID", "Requisito", "Caso", "Datos usados", "Resultado esperado", "Resultado obtenido", "Estado", "Tiempo (ms)", "Ejecutado"]];
for (const i of incrementos) {
  md += `## ${NOMBRES[i.incremento]}\n\nEjecutado: ${i.ejecutado}\n\n`;
  md += "| ID | Requisito | Caso | Datos usados | Resultado esperado | Resultado obtenido | Estado |\n|---|---|---|---|---|---|---|\n";
  for (const c of i.casos) {
    md += `| ${c.id} | ${celda(c.requisito)} | ${celda(c.descripcion)} | ${celda(c.datos)} | ${celda(c.esperado)} | ${celda(c.obtenido)} | ${c.estado} |\n`;
    csv.push([i.incremento, c.id, c.requisito, c.descripcion, c.datos, c.esperado, c.obtenido, c.estado, c.ms, i.ejecutado]);
  }
  md += "\n";
}
writeFileSync(path.join(CARPETA, "matriz-de-pruebas.md"), md);
writeFileSync(path.join(CARPETA, "matriz-de-pruebas.csv"), "﻿" + csv.map((f) => f.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(";")).join("\r\n"));
console.log(`Matriz con ${total.length} casos en tests/resultados/`);
