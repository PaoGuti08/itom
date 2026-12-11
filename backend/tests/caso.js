// Registra cada prueba como un caso de la matriz de pruebas del trabajo de grado.
// Cada caso guarda: incremento, id, requisito, descripción, datos usados, resultado esperado,
// resultado obtenido (lo que devuelve la prueba) y si pasó. Al final se escribe en tests/resultados/.
import { test, after } from "node:test";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CARPETA = path.join(path.dirname(fileURLToPath(import.meta.url)), "resultados");

export function matriz(incremento) {
  const casos = [];
  after(() => {
    mkdirSync(CARPETA, { recursive: true });
    writeFileSync(path.join(CARPETA, `incremento-${incremento}.json`), JSON.stringify({ incremento, ejecutado: new Date().toISOString(), casos }, null, 2));
  });
  // fn debe devolver un texto corto con lo que se obtuvo (por ejemplo "409 · Ya existe un activo con ese serial")
  return function caso(id, { requisito, descripcion, datos, esperado }, fn) {
    test(`${id} · ${descripcion}`, async () => {
      const registro = { id, requisito, descripcion, datos, esperado, obtenido: "", estado: "Falló" };
      casos.push(registro);
      const inicio = performance.now();
      try {
        registro.obtenido = String((await fn()) ?? "");
        registro.estado = "Pasó";
      } catch (e) {
        registro.obtenido = `Error: ${e.message.split("\n")[0]}`;
        throw e;
      } finally {
        registro.ms = Math.round(performance.now() - inicio);
      }
    });
  };
}

// "201", "409 · Ya existe…": código HTTP y mensaje de la respuesta
export const resp = (r) => `${r.status}${r.body?.error ? ` · ${r.body.error}` : ""}`;
