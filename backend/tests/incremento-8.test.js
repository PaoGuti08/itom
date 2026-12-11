// Octavo incremento (entrega final): Portal de Informes por período (CU12, RF15, RF16, RF17).
// POS, Conectividad, Compras y Activos de la semana, el mes o el año, y el consolidado de Operaciones TI
// con cada indicador frente al período anterior.
import { before, after } from "node:test";
import assert from "node:assert/strict";
import { prepararBase, cerrar, prisma, api, request, app } from "./helpers.js";
import { matriz, resp } from "./caso.js";
import { periodo, anterior, diasHabiles } from "../src/routes/informes.js";

const caso = matriz(8);
before(prepararBase);
after(cerrar);

const d = (s) => new Date(`${s}T00:00:00Z`);

caso("I8-01", {
  requisito: "CU12 / RF15", descripcion: "Cálculo de los períodos y del período anterior",
  datos: "Fecha miércoles 2026-11-25", esperado: "Semana 23 al 29 de nov (anterior 16 al 22); mes noviembre (anterior octubre); año 2026 (anterior 2025)",
}, async () => {
  const s = periodo("semanal", d("2026-11-25"));
  const m = periodo("mensual", d("2026-11-25"));
  const a = periodo("anual", d("2026-11-25"));
  assert.equal(s.inicio.toISOString().slice(0, 10), "2026-11-23");
  assert.equal(s.nombre, "Semana del 23 al 29 de noviembre de 2026");
  assert.equal(anterior(s).inicio.toISOString().slice(0, 10), "2026-11-16");
  assert.equal(m.nombre, "Noviembre 2026");
  assert.equal(anterior(m).nombre, "Octubre 2026");
  assert.equal(anterior(a).nombre, "Año 2025");
  return `${s.nombre} · ${m.nombre} (anterior ${anterior(m).nombre}) · ${a.nombre}`;
});

caso("I8-02", {
  requisito: "CU12 / RF15", descripcion: "Días hábiles de instalación (sin sábados ni domingos)",
  datos: "Del viernes 2026-11-20 al lunes 2026-11-30; mismo día", esperado: "6 días hábiles; 0",
}, async () => {
  const n = diasHabiles(d("2026-11-20"), d("2026-11-30"));
  assert.equal(n, 6);
  assert.equal(diasHabiles(d("2026-11-20"), d("2026-11-20")), 0);
  return `${n} días hábiles · mismo día 0`;
});

caso("I8-03", {
  requisito: "CU12 / RF13 / RF15", descripcion: "Aperturas del período con conectividad instalada",
  datos: "Datos ficticios: 3 tiendas abren en las últimas semanas, 2 con el canal instalado antes de abrir; informe anual", esperado: "3 aperturas recientes en el detalle; las 2 con canal marcadas con conectividad y la otra pendiente",
}, async () => {
  const r = await api.get("gestor", "/api/informes?tipo=anual");
  assert.equal(r.status, 200);
  const recientes = r.body.conectividad.detalleAperturas.filter((a) => a.apertura >= new Date(Date.now() - 40 * 86400000).toISOString().slice(0, 10));
  assert.equal(recientes.length, 3);
  assert.equal(recientes.filter((a) => a.conConectividad).length, 2);
  const c = r.body.conectividad;
  return `${c.aperturas} aperturas en ${r.body.periodo.nombre}, ${c.conConectividad} con conectividad (${c.pctConConectividad} %) · ${c.instalaciones} instalaciones, ${c.diasHabilesInstalacion} días hábiles en promedio`;
});

caso("I8-04", {
  requisito: "CU12 / RF06 / RF15 / RN04", descripcion: "POS del período: inoperativas, disponibilidad y tasa de solución",
  datos: "Dos cortes de los últimos 20 minutos: el primero con 2 POS en falla, el segundo recupera 1", esperado: "Inoperativas al cierre 1; reportados 2, solucionados 1, tasa 50 %; disponibilidad = 1 − 1 ÷ puestos de tiendas no cerradas",
}, async () => {
  const t = await prisma.tienda.findFirst({ where: { cliente: { startsWith: "99" }, centro: { regional: { abreviacion: "ATN" } } } });
  const fila = (n, pos) => ({ fila: n, host: `${pos}-${t.codigoTienda}-10.0.0.${pos}-T`, pos, estado: "Offline" });
  const hace = (min) => new Date(Date.now() - min * 60000).toISOString();
  const c1 = await api.post("gestor", "/api/pos/cortes", { fechaHora: hace(20), archivo: "monitoreo-1.xlsx", filas: [fila(2, 1), fila(3, 2)] });
  const c2 = await api.post("gestor", "/api/pos/cortes", { fechaHora: hace(10), archivo: "monitoreo-2.xlsx", filas: [fila(2, 1)] });
  assert.ok([c1.status, c2.status].every((s) => s === 201), `${resp(c1)} ${resp(c2)}`);
  const r = await api.get("gestor", "/api/informes?tipo=semanal");
  const p = r.body.pos;
  const { _sum } = await prisma.tienda.aggregate({ where: { estado: { not: "CE" } }, _sum: { puestosPos: true } });
  assert.equal(p.inoperativas, 1);
  assert.equal(p.reportados, 2);
  assert.equal(p.solucionados, 1);
  assert.equal(p.tasaSolucion, 50);
  assert.equal(p.disponibilidad, Math.round((1 - 1 / _sum.puestosPos) * 1000) / 10);
  return `inoperativas ${p.inoperativas} de ${p.puestos} puestos · disponibilidad ${p.disponibilidad} % · tasa de solución ${p.tasaSolucion} %`;
});

caso("I8-05", {
  requisito: "CU12 / RF15", descripcion: "Consolidado Operaciones TI con el período anterior",
  datos: "Informe mensual", esperado: "18 indicadores (POS, Conectividad, Backlog, Compras, Activos), cada uno con actual, anterior y variación",
}, async () => {
  const r = await api.get("gestor", "/api/informes?tipo=mensual");
  assert.equal(r.status, 200);
  assert.equal(r.body.consolidado.length, 18);
  assert.deepEqual([...new Set(r.body.consolidado.map((f) => f.area))], ["POS", "Conectividad", "Backlog", "Compras", "Activos"]);
  const e = r.body.consolidado.find((f) => f.indicador === "Entradas registradas");
  const [{ n }] = await prisma.$queryRaw`SELECT count(*)::int AS n FROM movimiento WHERE tipo = 'entrada' AND fecha >= ${new Date(r.body.periodo.desde)} AND fecha < ${new Date(new Date(r.body.periodo.hasta).getTime() + 86400000)}`;
  assert.equal(e.actual, n);
  return `${r.body.periodo.nombre} vs ${r.body.anterior.nombre} · entradas ${e.actual} (SQL ${n}) vs ${e.anterior}`;
});

caso("I8-06", {
  requisito: "CU12 / RF18", descripcion: "Quién consulta el portal y con qué alcance",
  datos: "Coordinador ATN y ATS; invitado; analista; tipo «diario»", esperado: "Coordinador 200 con sus regionales; invitado 200; analista 403; tipo no válido 400",
}, async () => {
  const c = await api.get("coordinador", "/api/informes?tipo=anual");
  const { firmarToken } = await import("../src/lib/auth.js");
  const u = await prisma.usuario.findFirst({ where: { rol: "invitado" } });
  const i = await request(app).get("/api/informes").set("Authorization", `Bearer ${firmarToken(u)}`);
  const a = await api.get("analista", "/api/informes");
  const x = await api.get("gestor", "/api/informes?tipo=diario");
  assert.deepEqual([c.status, i.status, a.status, x.status], [200, 200, 403, 400]);
  assert.ok(c.body.conectividad.detalleAperturas.every((t) => ["ATN", "ATS"].includes(t.regional)));
  return `coordinador ${c.status} (${c.body.alcance}) · invitado ${i.status} · analista ${resp(a)} · ${resp(x)}`;
});
