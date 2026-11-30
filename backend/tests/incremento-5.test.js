// Quinto incremento (entrega final): candidatos a renovación (CU06) y tablero básico de indicadores (CU11).
import { before, after } from "node:test";
import assert from "node:assert/strict";
import { prepararBase, cerrar, prisma, api } from "./helpers.js";
import { matriz, resp } from "./caso.js";
import { mesesDesde } from "../src/routes/renovacion.js";

const caso = matriz(5);
before(prepararBase);
after(cerrar);

// ---------- CU06 Renovación ----------
caso("I5-01", {
  requisito: "CU06 / RF12 / RN06", descripcion: "Lista de candidatos a renovación por obsolescencia: equipos fuera de garantía",
  datos: "Gestor; 50 activos ficticios (garantía de 3 años, compras 2019-2025)", esperado: "Solo activos no retirados con la garantía vencida; el total coincide con un cálculo manual en SQL",
}, async () => {
  const r = await api.get("gestor", "/api/renovacion");
  assert.equal(r.status, 200);
  const [{ n }] = await prisma.$queryRaw`SELECT count(*)::int AS n FROM activo WHERE estado <> 'retirado' AND fin_garantia <= CURRENT_DATE`;
  assert.equal(r.body.resumen.total, n);
  assert.ok(r.body.candidatos.every((c) => c.estado !== "retirado" && c.finGarantia));
  return `${r.body.resumen.total} candidatos fuera de garantía (cálculo manual: ${n})`;
});

caso("I5-02", {
  requisito: "CU06 / RF12", descripcion: "Un equipo con garantía vigente no es candidato, aunque tenga más de 5 años o el leasing vencido",
  datos: "Activo con garantía vigente", esperado: "No aparece en la lista de candidatos",
}, async () => {
  const vigente = await prisma.activo.findFirst({ where: { estado: { not: "retirado" }, finGarantia: { gt: new Date() } } });
  assert.ok(vigente);
  const r = await api.get("gestor", "/api/renovacion");
  assert.ok(!r.body.candidatos.some((c) => c.id === vigente.id));
  return `${vigente.serial} (garantía hasta ${vigente.finGarantia.toISOString().slice(0, 10)}) no aparece`;
});

caso("I5-06", {
  requisito: "CU06 / RF12", descripcion: "Tiempo de obsolescencia en meses y semáforo de prioridad",
  datos: "Candidatos ficticios; fin de garantía hace 30, 15 y 3 meses", esperado: "Meses desde el fin de la garantía; alta ≥ 24, media 12 a 23, baja < 12; ordenados de mayor a menor",
}, async () => {
  const hoy = new Date(Date.UTC(2026, 10, 29));
  assert.deepEqual([mesesDesde("2024-05-29", hoy), mesesDesde("2025-08-30", hoy), mesesDesde("2026-08-29", hoy)], [30, 14, 3]);
  const r = await api.get("gestor", "/api/renovacion");
  const c = r.body.candidatos;
  assert.ok(c.every((x, i) => i === 0 || c[i - 1].mesesObsolescencia >= x.mesesObsolescencia));
  assert.ok(c.every((x) => x.prioridad === (x.mesesObsolescencia >= 24 ? "alta" : x.mesesObsolescencia >= 12 ? "media" : "baja")));
  const s = r.body.resumen;
  return `alta ${s.alta} · media ${s.media} · baja ${s.baja} · el primero lleva ${c[0]?.mesesObsolescencia} meses fuera de garantía`;
});

caso("I5-03", {
  requisito: "CU06 / RF18", descripcion: "El analista ve solo los candidatos de su regional",
  datos: "Analista ATN", esperado: "Todos los candidatos son de ATN",
}, async () => {
  const r = await api.get("analista", "/api/renovacion");
  assert.equal(r.status, 200);
  assert.ok(r.body.candidatos.every((c) => c.regional === "ATN"));
  return `${r.body.candidatos.length} candidatos, todos ATN`;
});

caso("I5-04", {
  requisito: "CU06 / RF12", descripcion: "No se pide la renovación por obsolescencia de un equipo en garantía",
  datos: "Solicitud de renovación con el serial de un equipo con garantía vigente", esperado: "400",
}, async () => {
  const vigente = await prisma.activo.findFirst({ where: { estado: "asignado", finGarantia: { gt: new Date() }, solicitudesReemplazo: { none: {} } }, include: { modelo: { include: { tipo: true } } } });
  const r = await api.post("gestor", "/api/compras/solicitudes", { ticket: "REQ-5004", tipoEquipo: vigente.modelo.tipo.nombre, tipo: "renovacion_obsolescencia", serialActual: vigente.serial });
  assert.equal(r.status, 400);
  return resp(r);
});

caso("I5-05", {
  requisito: "CU06 / RF18", descripcion: "Colaboración TI no consulta renovación",
  datos: "Usuario de Colaboración TI", esperado: "403",
}, async () => {
  const r = await api.get("colaboracion", "/api/renovacion");
  assert.equal(r.status, 403);
  return resp(r);
});

// ---------- CU11 Tablero de indicadores ----------
let tablero;
caso("I5-06", {
  requisito: "CU11 / RF15 / RNF01", descripcion: "Los indicadores coinciden con un cálculo manual de control",
  datos: "Gestor; base de prueba con 50 activos y 100 movimientos", esperado: "I4 = 0 % de seriales duplicados; I8 = 100 % de salidas con entrada previa; total de activos igual al conteo en SQL",
}, async () => {
  const r = await api.get("gestor", "/api/indicadores");
  assert.equal(r.status, 200);
  tablero = r.body;
  const ind = Object.fromEntries(r.body.indicadores.map((i) => [i.id, i]));
  assert.equal(ind.I4.valor, 0);
  assert.equal(ind.I8.valor, 100);
  const total = await prisma.activo.count({ where: { regionalId: { not: null } } });
  assert.equal(r.body.activos.total, total);
  return `I4 ${ind.I4.valor} % (${ind.I4.detalle}) · I8 ${ind.I8.valor} % (${ind.I8.detalle}) · activos ${r.body.activos.total} = ${total}`;
});

caso("I5-07", {
  requisito: "CU11 / RF15", descripcion: "I7 refleja las recepciones de los despachos",
  datos: "Despacho de 2 equipos a ATN; se recibe 1 (además de los despachos ya recibidos de los datos de prueba)", esperado: "I7 = (recibidas antes + 1) ÷ (unidades antes + 2)",
}, async () => {
  const previo = (await api.get("gestor", "/api/indicadores")).body.indicadores.find((i) => i.id === "I7");
  const [rec0, uni0] = previo.detalle.match(/\d+/g).map(Number);
  const hoy = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
  const filas = ["IND0001", "IND0002"].map((serial, i) => ({ fila: i + 2, regional: "ATN", guia: "GUIA-IND", fecha: hoy, tipo: "PDA", modelo: "TC15", serial }));
  assert.equal((await api.post("gestor", "/api/despachos/importar", { origen: "mayorista", filas })).status, 201);
  const item = await prisma.despachoItem.findFirst({ where: { serial: "IND0001" } });
  await api.post("analista", `/api/despachos/items/${item.id}/recepcion`, { llego: true, sinDanos: true, funciona: true, accesoriosCompletos: true });
  const r = await api.get("gestor", "/api/indicadores");
  const i7 = r.body.indicadores.find((i) => i.id === "I7");
  assert.equal(i7.detalle, `${rec0 + 1} de ${uni0 + 2} unidades`);
  return `I7 ${i7.valor} % (${i7.detalle})`;
});

caso("I5-08", {
  requisito: "CU11 / RF15", descripcion: "POS en falla del último corte por coordinador",
  datos: "Corte con 2 POS en falla de una tienda de ATN", esperado: "En falla 2; el coordinador de ATN tiene 2",
}, async () => {
  const t = await prisma.tienda.findFirst({ where: { centro: { regional: { abreviacion: "ATN" } } } });
  const host = (n) => `${n}-${t.codigoTienda}-10.0.0.${n}-T`;
  await api.post("gestor", "/api/pos/cortes", { fechaHora: new Date(Date.now() - 3600000).toISOString(), filas: [
    { fila: 2, host: host(1), pos: 1, estado: "Defective" }, { fila: 3, host: host(2), pos: 2, estado: "Offline" },
  ] });
  const r = await api.get("gestor", "/api/indicadores");
  assert.equal(r.body.pos.enFalla, 2);
  const c = r.body.pos.porCoordinador.find((x) => /Coordinador Pruebas/.test(x.coordinador));
  assert.equal(c.total, 2);
  return `En falla ${r.body.pos.enFalla} · ${c.coordinador}: ${c.total}`;
});

caso("I5-09", {
  requisito: "CU11 / RF18", descripcion: "El invitado consulta el tablero; el analista no",
  datos: "Invitado (código de ingreso) y analista ATN", esperado: "Invitado 200; analista 403",
}, async () => {
  const { firmarToken } = await import("../src/lib/auth.js");
  const { request, app } = await import("./helpers.js");
  const u = await prisma.usuario.findFirst({ where: { rol: "invitado" } });
  const inv = await request(app).get("/api/indicadores").set("Authorization", `Bearer ${firmarToken(u)}`);
  const ana = await api.get("analista", "/api/indicadores");
  assert.equal(inv.status, 200);
  assert.equal(ana.status, 403);
  return `Invitado ${inv.status} · analista ${resp(ana)}`;
});

caso("I5-10", {
  requisito: "CU11 / RF18", descripcion: "El coordinador ve los indicadores de sus regionales",
  datos: "Coordinador de ATN y ATS", esperado: "Total de activos igual a los de ATN y ATS",
}, async () => {
  const r = await api.get("coordinador", "/api/indicadores");
  const n = await prisma.activo.count({ where: { regional: { abreviacion: { in: ["ATN", "ATS"] } } } });
  assert.equal(r.status, 200);
  assert.equal(r.body.activos.total, n);
  return `${r.body.alcance} · ${r.body.activos.total} activos (SQL: ${n})`;
});
