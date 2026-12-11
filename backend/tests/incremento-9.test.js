// Noveno incremento (entrega final): backlog de la mesa de ayuda en el Portal de Informes (CU12, RF15, RF16).
// El gestor sube el reporte semanal de casos y el portal calcula, por coordinador y asistente,
// los abiertos, los pendientes por repuesto, el backlog, los asignados, los cerrados y el tiempo de cierre.
import { before, after } from "node:test";
import assert from "node:assert/strict";
import { prepararBase, cerrar, prisma, api } from "./helpers.js";
import { matriz, resp } from "./caso.js";
import { grupoEstado } from "../src/routes/backlog.js";

const caso = matriz(9);
before(prepararBase);
after(cerrar);

// Reporte ficticio con corte el domingo 15 de junio de 2025 (semana del 9 al 15 de junio)
const fila = (n, numero, especialista, estado, fechaRegistro, extra = {}) => ({ fila: n, numero, especialista, estado, fechaRegistro, tipo: "Incidente", ...extra });
const REPORTE = [
  fila(2, "R-1", "Asistente X", "En Proceso", "2025-06-10T08:00:00"),
  fila(3, "R-2", "Asistente X", "Pendiente por Repuesto", "2025-06-01T09:00:00"),
  fila(4, "R-3", "Asistente X", "Solucionado", "2025-06-10T08:00:00", { fechaSolucion: "2025-06-11T08:00:00", cumpleSla: "Cumple" }),
  fila(5, "R-4", "Asistente Y", "Cerrado", "09/06/2025 10:00", { fechaCierre: "09/06/2025 14:00", cumpleSla: "No cumple" }),
  fila(6, "R-5", "Asistente Y", "Cancelado", "2025-06-12T10:00:00"),
  fila(7, "R-6", "Asistente Y", "Registrado", "2025-06-14T16:30:00"),
  fila(8, "R-7", "Asistente Y", "Solucionado", "2025-06-02T08:00:00", { fechaSolucion: "2025-06-03T08:00:00" }),
];
const conCoordinador = (filas) => filas.map((f) => ({ ...f, coordinador: f.especialista === "Asistente X" ? "Coordinador T1" : "Coordinador T2" }));

caso("I9-01", {
  requisito: "CU12 / RF15", descripcion: "Clasificación de los estados de la mesa de ayuda",
  datos: "Registrado, En Proceso, Suspendido, Reabierto, Pendiente por Repuesto, Solucionado, Cerrado, Cancelado",
  esperado: "Abierto los cuatro primeros; repuesto; cerrado; cerrado; cancelado (no cuenta)",
}, async () => {
  const estados = ["Registrado", "En Proceso", "Suspendido", "Reabierto", "Pendiente por Repuesto", "Solucionado", "Cerrado", "Cancelado"];
  const grupos = estados.map(grupoEstado);
  assert.deepEqual(grupos, ["abierto", "abierto", "abierto", "abierto", "repuesto", "cerrado", "cerrado", "cancelado"]);
  return estados.map((e, i) => `${e}: ${grupos[i]}`).join(" · ");
});

caso("I9-02", {
  requisito: "CU12 / RF15 / RF16", descripcion: "Indicadores de backlog de la semana por coordinador y asistente",
  datos: "Reporte con corte 2025-06-15: 7 casos de 2 asistentes (1 cancelado, 1 solucionado antes de la semana, 1 cerrado con solo fecha de cierre en formato dd/mm/aaaa)",
  esperado: "Backlog 3 (2 abiertos + 1 por repuesto); asignados 4, cerrados 2, 50 % solucionado; cierre promedio 14 h; Asistente X backlog 2 y 24 h, Asistente Y backlog 1 y 4 h; SLA 50 %",
}, async () => {
  const c = await api.post("gestor", "/api/backlog/cortes", { fecha: "2025-06-15", archivo: "reporte-casos.xlsx", filas: conCoordinador(REPORTE) });
  assert.equal(c.status, 201, resp(c));
  assert.deepEqual([c.body.casos, c.body.abiertos, c.body.porRepuesto, c.body.cerrados], [7, 2, 1, 3]);
  const r = await api.get("gestor", "/api/informes?tipo=semanal&fecha=2025-06-12");
  assert.equal(r.status, 200, resp(r));
  const b = r.body.backlog;
  assert.equal(b.corte.slice(0, 10), "2025-06-15");
  assert.deepEqual([b.abiertos, b.porRepuesto, b.backlog, b.asignados, b.cerrados, b.pctSolucion, b.horasCierre, b.cumpleSla], [2, 1, 3, 4, 2, 50, 14, 50]);
  const x = b.porAsistente.find((a) => a.asistente === "Asistente X");
  const y = b.porAsistente.find((a) => a.asistente === "Asistente Y");
  assert.deepEqual([x.coordinador, x.backlog, x.asignados, x.cerrados, x.horasCierre], ["Coordinador T1", 2, 2, 1, 24]);
  assert.deepEqual([y.coordinador, y.backlog, y.asignados, y.cerrados, y.horasCierre], ["Coordinador T2", 1, 2, 1, 4]);
  assert.deepEqual(b.porCoordinador.map((k) => k.coordinador), ["Coordinador T1", "Coordinador T2"]);
  const fila = r.body.consolidado.find((f) => f.indicador === "Backlog al corte");
  assert.equal(fila.actual, 3);
  return `${r.body.periodo.nombre}: backlog ${b.backlog} (${b.abiertos} abiertos + ${b.porRepuesto} por repuesto) · ${b.cerrados} de ${b.asignados} solucionados (${b.pctSolucion} %) · cierre ${b.horasCierre} h · X ${x.backlog}/${x.horasCierre} h · Y ${y.backlog}/${y.horasCierre} h`;
});

caso("I9-03", {
  requisito: "CU12 / RF15", descripcion: "Coordinador tomado del reporte anterior cuando el archivo no trae la columna",
  datos: "Reporte con corte 2025-06-22 sin columna Coordinador, con los mismos asistentes y uno nuevo",
  esperado: "Asistente X con Coordinador T1 y Asistente Y con Coordinador T2 (del corte del 15); el asistente nuevo queda «Sin coordinador»",
}, async () => {
  const filas = [...REPORTE, fila(9, "R-8", "Asistente Z", "En Proceso", "2025-06-20T08:00:00")];
  const c = await api.post("gestor", "/api/backlog/cortes", { fecha: "2025-06-22", archivo: "reporte-sin-coordinador.xlsx", filas });
  assert.equal(c.status, 201, resp(c));
  assert.equal(c.body.sinCoordinador, 1);
  const r = await api.get("gestor", "/api/informes?tipo=semanal&fecha=2025-06-22");
  const por = Object.fromEntries(r.body.backlog.porAsistente.map((a) => [a.asistente, a.coordinador]));
  assert.deepEqual(por, { "Asistente X": "Coordinador T1", "Asistente Y": "Coordinador T2", "Asistente Z": "Sin coordinador" });
  return Object.entries(por).map(([a, k]) => `${a}: ${k}`).join(" · ");
});

caso("I9-04", {
  requisito: "CU12 / RF16", descripcion: "Volver a subir el reporte de la misma fecha lo reemplaza",
  datos: "Se sube otra vez el corte 2025-06-15 con solo 2 casos",
  esperado: "Un único reporte con fecha 2025-06-15, con 2 casos",
}, async () => {
  const c = await api.post("gestor", "/api/backlog/cortes", { fecha: "2025-06-15", archivo: "reporte-corregido.xlsx", filas: conCoordinador(REPORTE.slice(0, 2)) });
  assert.equal(c.status, 201, resp(c));
  const cortes = await prisma.corteBacklog.findMany({ where: { fecha: new Date("2025-06-15") }, include: { _count: { select: { casos: true } } } });
  assert.equal(cortes.length, 1);
  assert.equal(cortes[0]._count.casos, 2);
  assert.equal(cortes[0].archivo, "reporte-corregido.xlsx");
  return `${cortes.length} reporte del 2025-06-15 (${cortes[0].archivo}) con ${cortes[0]._count.casos} casos`;
});

caso("I9-05", {
  requisito: "CU12 / RF16 / RNF04", descripcion: "Validación del reporte cargado",
  datos: "Fila sin especialista; caso repetido; fecha de corte futura; archivo sin filas",
  esperado: "400 con el número de fila y el error; 400 por repetido; 400 por fecha futura; 400 sin casos; no se guarda ningún reporte",
}, async () => {
  const antes = await prisma.corteBacklog.count();
  const a = await api.post("gestor", "/api/backlog/cortes", { fecha: "2025-07-06", archivo: "x.xlsx", filas: [{ ...REPORTE[0], especialista: "" }] });
  const b = await api.post("gestor", "/api/backlog/cortes", { fecha: "2025-07-06", archivo: "x.xlsx", filas: [REPORTE[0], { ...REPORTE[1], numero: "r-1", fila: 3 }] });
  const c = await api.post("gestor", "/api/backlog/cortes", { fecha: "2099-01-01", archivo: "x.xlsx", filas: REPORTE });
  const d = await api.post("gestor", "/api/backlog/cortes", { fecha: "2025-07-06", archivo: "x.xlsx", filas: [] });
  assert.deepEqual([a.status, b.status, c.status, d.status], [400, 400, 400, 400]);
  assert.equal(a.body.errores[0].fila, 2);
  assert.match(a.body.errores[0].error, /especialista/);
  assert.match(b.body.errores[0].error, /R-1 está repetido/);
  assert.equal(await prisma.corteBacklog.count(), antes);
  return `${a.body.errores[0].fila}: ${a.body.errores[0].error} · ${b.body.errores[0].error} · ${resp(c)} · ${resp(d)}`;
});

caso("I9-06", {
  requisito: "CU12 / RF18 / RNF02", descripcion: "Quién sube y quién consulta los reportes de backlog",
  datos: "Coordinador sube un reporte; coordinador y analista consultan los reportes cargados",
  esperado: "Coordinador no puede subir (403) pero sí consultar (200); analista 403",
}, async () => {
  const s = await api.post("coordinador", "/api/backlog/cortes", { fecha: "2025-07-06", archivo: "x.xlsx", filas: REPORTE });
  const c = await api.get("coordinador", "/api/backlog/cortes");
  const a = await api.get("analista", "/api/backlog/cortes");
  assert.deepEqual([s.status, c.status, a.status], [403, 200, 403]);
  assert.ok(c.body.some((k) => k.fecha.startsWith("2025-06-15")));
  return `subir como coordinador ${resp(s)} · consultar como coordinador ${c.status} (${c.body.length} reportes) · analista ${resp(a)}`;
});
