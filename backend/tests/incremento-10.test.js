// Décimo incremento (entrega final): módulo Backlog con las hojas del libro de la mesa de ayuda
// (Top 10 con la semana anterior, backlog nacional, backlog por mes de registro y detalle de casos)
// y Portal de Ayuda con las preguntas frecuentes, la guía de usuario y el chat con Tommy.
import { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { prepararBase, cerrar, api } from "./helpers.js";
import { matriz, resp } from "./caso.js";
import { PREGUNTAS, GUIA, responder } from "../../frontend/src/lib/ayuda.js";

const caso = matriz(10);
before(prepararBase);
after(cerrar);

// Dos reportes ficticios de marzo de 2024, uno por semana (domingo 3 y domingo 10)
const f = (n, numero, especialista, coordinador, estado, fechaRegistro, extra = {}) =>
  ({ fila: n, numero, especialista, coordinador, estado, fechaRegistro, tipo: "Incidente", ...extra });
const SEMANA_1 = [
  f(2, "T-1", "Asistente P", "Coordinador K1", "En Proceso", "2024-03-01T08:00:00"),
  f(3, "T-2", "Asistente Q", "Coordinador K2", "Registrado", "2024-03-02T08:00:00"),
  f(4, "T-3", "Asistente Q", "Coordinador K2", "Registrado", "2024-02-20T08:00:00"),
];
const SEMANA_2 = [
  f(2, "T-1", "Asistente P", "Coordinador K1", "En Proceso", "2024-03-01T08:00:00"),
  f(3, "T-4", "Asistente P", "Coordinador K1", "Reabierto", "2024-03-05T08:00:00"),
  f(4, "T-5", "Asistente P", "Coordinador K1", "Pendiente por Repuesto", "2024-02-15T08:00:00"),
  f(5, "T-2", "Asistente Q", "Coordinador K2", "Solucionado", "2024-03-02T08:00:00", { fechaSolucion: "2024-03-04T08:00:00" }),
  f(6, "T-3", "Asistente Q", "Coordinador K2", "En Proceso", "2024-02-20T08:00:00"),
  f(7, "T-6", "Asistente R", "Coordinador K2", "Cancelado", "2024-03-08T08:00:00"),
];

caso("I10-01", {
  requisito: "CU12 / RF15", descripcion: "Backlog sin reportes anteriores a la fecha elegida",
  datos: "Consulta del resumen con fecha 2020-01-01, anterior a cualquier reporte",
  esperado: "200 sin corte, con la lista de fechas disponibles para el calendario",
}, async () => {
  const r = await api.get("gestor", "/api/backlog/resumen?fecha=2020-01-01");
  assert.equal(r.status, 200, resp(r));
  assert.equal(r.body.corte, null);
  assert.ok(Array.isArray(r.body.fechas));
  return `${r.status} · corte ${r.body.corte} · ${r.body.fechas.length} fechas disponibles`;
});

caso("I10-02", {
  requisito: "CU12 / RF15 / RF16", descripcion: "Top 10 comparado con la semana anterior y backlog nacional por coordinador",
  datos: "Reportes del 2024-03-03 (P backlog 1, Q backlog 2) y del 2024-03-10 (P backlog 3 con 1 por repuesto, Q backlog 1 y 1 solucionado en 48 h, R solo cancelado)",
  esperado: "Top backlog: P 1.º (antes 2.º), Q 2.º (antes 1.º); top solución: Q 1.º sin puesto anterior; backlog nacional sin repuestos: K1 1→2, K2 2→1; semana anterior 2024-03-03",
}, async () => {
  for (const [fecha, filas] of [["2024-03-03", SEMANA_1], ["2024-03-10", SEMANA_2]]) {
    const c = await api.post("gestor", "/api/backlog/cortes", { fecha, archivo: `casos-${fecha}.xlsx`, filas });
    assert.equal(c.status, 201, resp(c));
  }
  const r = await api.get("gestor", "/api/backlog/resumen?fecha=2024-03-10");
  assert.equal(r.status, 200, resp(r));
  const b = r.body;
  assert.equal(b.corte.fecha, "2024-03-10");
  assert.equal(b.semanaAnterior.fecha, "2024-03-03");
  assert.deepEqual(b.topBacklog.map((a) => [a.asistente, a.backlog, a.puesto, a.puestoAntes]), [["Asistente P", 3, 1, 2], ["Asistente Q", 1, 2, 1]]);
  assert.deepEqual(b.topSolucion.map((a) => [a.asistente, a.cerrados, a.puesto, a.puestoAntes, a.horasCierre]), [["Asistente Q", 1, 1, null, 48]]);
  const nac = Object.fromEntries(b.backlogNacional.map((k) => [k.coordinador, [k.anterior, k.actual]]));
  assert.deepEqual(nac, { "Coordinador K1": [1, 2], "Coordinador K2": [2, 1] });
  const p = b.topBacklog[0];
  assert.equal(p.reabiertos, 1);
  return `Top backlog: ${b.topBacklog.map((a) => `${a.asistente} ${a.backlog} (${a.puesto}.º, antes ${a.puestoAntes}.º)`).join(", ")} · Top solución: ${b.topSolucion.map((a) => `${a.asistente} ${a.cerrados} en ${a.horasCierre} h`).join(", ")} · Nacional: ${b.backlogNacional.map((k) => `${k.coordinador} ${k.anterior}→${k.actual}`).join(", ")}`;
});

caso("I10-03", {
  requisito: "CU12 / RF15", descripcion: "Backlog por estado y por mes de registro",
  datos: "Reporte del 2024-03-10",
  esperado: "Estados del backlog: En Proceso, Pendiente por Repuesto, Reabierto; K1 con 3 y K2 con 1; meses de registro 2024-02 y 2024-03; P con 1 de febrero y 2 de marzo",
}, async () => {
  const b = (await api.get("gestor", "/api/backlog/resumen?fecha=2024-03-10")).body;
  assert.deepEqual(b.estados, ["En Proceso", "Pendiente por Repuesto", "Reabierto"]);
  assert.deepEqual(b.backlogPorEstado.map((k) => [k.coordinador, k.total]), [["Coordinador K1", 3], ["Coordinador K2", 1]]);
  assert.deepEqual(b.mesesRegistro, ["2024-02", "2024-03"]);
  const p = b.porMesRegistro.find((x) => x.asistente === "Asistente P");
  assert.deepEqual(p.meses, { "2024-02": 1, "2024-03": 2 });
  return `Estados: ${b.estados.join(", ")} · ${b.backlogPorEstado.map((k) => `${k.coordinador} ${k.total}`).join(", ")} · Meses: ${b.mesesRegistro.join(", ")} · P ${JSON.stringify(p.meses)}`;
});

caso("I10-04", {
  requisito: "CU12 / RF16", descripcion: "Detalle de casos del reporte por grupo, estado y búsqueda",
  datos: "Reporte del 2024-03-10: grupo backlog, grupo mes, estado Reabierto, búsqueda «asistente q», límite 2",
  esperado: "Backlog 4 casos; del mes 4 (incluido el cancelado); Reabierto 1 (T-4); búsqueda 2 casos de Q; con límite 2 el total sigue en 6 y se devuelven 2",
}, async () => {
  const g = async (q) => (await api.get("gestor", `/api/backlog/casos?fecha=2024-03-10&${q}`)).body;
  const backlog = await g("grupo=backlog");
  const mes = await g("grupo=mes");
  const reab = await g("estado=Reabierto");
  const q = await g("q=asistente%20q");
  const lim = await g("limite=2");
  assert.deepEqual([backlog.total, mes.total, reab.total, q.total, lim.total, lim.casos.length], [4, 4, 1, 2, 6, 2]);
  assert.equal(reab.casos[0].numero, "T-4");
  return `backlog ${backlog.total} · mes ${mes.total} · Reabierto ${reab.total} (${reab.casos[0].numero}) · búsqueda ${q.total} · límite ${lim.casos.length} de ${lim.total}`;
});

caso("I10-05", {
  requisito: "CU12 / RF18 / RNF02 / RNF04", descripcion: "Acceso al Backlog por rol y validación de la consulta",
  datos: "Subgerencia, coordinador y analista consultan el resumen; detalle sin fecha y con una fecha sin reporte",
  esperado: "Subgerencia 200, coordinador 200, analista 403; sin fecha 400; fecha sin reporte 404",
}, async () => {
  const s = await api.get("subgerencia", "/api/backlog/resumen?fecha=2024-03-10");
  const c = await api.get("coordinador", "/api/backlog/resumen?fecha=2024-03-10");
  const a = await api.get("analista", "/api/backlog/resumen?fecha=2024-03-10");
  const sinFecha = await api.get("gestor", "/api/backlog/casos");
  const sinReporte = await api.get("gestor", "/api/backlog/casos?fecha=2024-03-09");
  assert.deepEqual([s.status, c.status, a.status, sinFecha.status, sinReporte.status], [200, 200, 403, 400, 404]);
  return `subgerencia ${s.status} · coordinador ${c.status} · analista ${resp(a)} · sin fecha ${resp(sinFecha)} · ${resp(sinReporte)}`;
});

caso("I10-06", {
  requisito: "RNF06 / Anexo B", descripcion: "Tommy responde con la pregunta frecuente que corresponde",
  datos: "«¿Cómo registro un traslado de un equipo?», «hasta cuándo es el corte de compras», «olvidé la contraseña»",
  esperado: "Primera respuesta de cada una: registrar movimiento (Activos), corte del día 15 (Compras), restablecer contraseña (General)",
}, async () => {
  const preguntas = ["¿Cómo registro un traslado de un equipo?", "hasta cuándo es el corte de compras", "olvidé la contraseña"];
  const primeras = preguntas.map((t) => responder(t)[0]);
  assert.ok(primeras.every(Boolean));
  assert.deepEqual(primeras.map((x) => x.modulo), ["Activos", "Compras", "General"]);
  assert.match(primeras[0].p, /traslado/);
  assert.match(primeras[1].p, /corte/);
  assert.match(primeras[2].p, /contraseña/);
  return primeras.map((x, i) => `«${preguntas[i]}» → ${x.modulo}: ${x.p}`).join(" · ");
});

caso("I10-07", {
  requisito: "RNF06 / Anexo B", descripcion: "Tommy no inventa respuestas",
  datos: "Mensaje vacío, solo palabras vacías («cómo hago para») y un texto sin relación («xyzzy plugh»)",
  esperado: "Ninguna respuesta en los tres casos (el chat ofrece ir al Portal de Ayuda)",
}, async () => {
  const r = ["", "cómo hago para", "xyzzy plugh"].map((t) => responder(t).length);
  assert.deepEqual(r, [0, 0, 0]);
  return `respuestas: ${r.join(", ")}`;
});

caso("I10-08", {
  requisito: "RNF06 / Anexo B", descripcion: "La guía de usuario cubre los módulos y lleva a pantallas que existen",
  datos: `${GUIA.length} guías y ${PREGUNTAS.length} preguntas frecuentes del Portal de Ayuda; rutas de App.jsx`,
  esperado: "Cada guía tiene pasos y una ruta registrada en la aplicación",
}, async () => {
  const app = readFileSync(new URL("../../frontend/src/App.jsx", import.meta.url), "utf8");
  const rutas = new Set([...app.matchAll(/path="([^"]+)"/g)].map((m) => m[1]));
  const sinRuta = GUIA.filter((g) => !rutas.has(g.a)).map((g) => g.a);
  const sinPasos = GUIA.filter((g) => !g.pasos?.length).map((g) => g.titulo);
  assert.deepEqual([sinRuta, sinPasos], [[], []]);
  const conPreguntas = new Set(PREGUNTAS.map((p) => p.modulo));
  const modulos = [...new Set(GUIA.map((g) => g.modulo))];
  const sinPreguntas = modulos.filter((m) => !conPreguntas.has(m));
  return `${GUIA.length} guías con ruta y pasos · módulos: ${modulos.join(", ")}${sinPreguntas.length ? ` · sin preguntas propias: ${sinPreguntas.join(", ")}` : ""}`;
});
