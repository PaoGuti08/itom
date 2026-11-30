// Tercer incremento: informe semanal de POS, informe diario por correo, maestro de tiendas (TiendasSAP y BCT),
// tabla de tiendas por alcance y preparación para el uso en el área.
import { before, after } from "node:test";
import assert from "node:assert/strict";
import { prepararBase, cerrar, request, app, prisma, api } from "./helpers.js";
import { matriz, resp } from "./caso.js";

const caso = matriz(3);
let semana, tA, tC, tB, corte1, corte2;

// Lunes de la semana pasada (fecha de Colombia), como aaaa-mm-dd
function lunesPasado() {
  const hoy = new Date(`${new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" })}T00:00:00Z`);
  const lunes = new Date(hoy.getTime() - (((hoy.getUTCDay() + 6) % 7) + 7) * 86400000);
  return lunes.toISOString().slice(0, 10);
}
const masDias = (iso, n) => new Date(new Date(`${iso}T00:00:00Z`).getTime() + n * 86400000).toISOString().slice(0, 10);
const host = (t, n) => `${n}-${t.codigoTienda}-10.0.0.${n}-TIENDA`;

before(async () => {
  await prepararBase();
  [tA, tC] = await prisma.tienda.findMany({ where: { centro: { regional: { abreviacion: "ATN" } } }, orderBy: { id: "asc" } });
  tB = await prisma.tienda.findFirst({ where: { centro: { regional: { abreviacion: "BOS" } } } });
  semana = lunesPasado();
  // Lunes 9:00 a. m. (Colombia): A1, A2 y B1 en falla. Miércoles 9:00 a. m.: sigue A1 y entra C1.
  const r1 = await api.post("gestor", "/api/pos/cortes", { fechaHora: `${semana}T14:00:00Z`, archivo: "lunes.xlsx", filas: [
    { fila: 2, host: host(tA, 1), pos: 1, estado: "Defective" },
    { fila: 3, host: host(tA, 2), pos: 2, estado: "Offline" },
    { fila: 4, host: host(tB, 3), pos: 1, estado: "Defective" },
  ] });
  const r2 = await api.post("gestor", "/api/pos/cortes", { fechaHora: `${masDias(semana, 2)}T14:00:00Z`, archivo: "miercoles.xlsx", filas: [
    { fila: 2, host: host(tA, 1), pos: 1, estado: "Defective" },
    { fila: 3, host: host(tC, 4), pos: 1, estado: "Offline" },
  ] });
  assert.equal(r1.status, 201);
  assert.equal(r2.status, 201);
  corte1 = r1.body.corteId;
  corte2 = r2.body.corteId;
});
after(cerrar);

// ---------- CU12 Informe semanal de POS ----------
caso("I3-01", {
  requisito: "CU12 / RF17", descripcion: "El informe semanal da un único total calculado desde los cortes",
  datos: "Semana pasada: corte del lunes (A1, A2, B1) y del miércoles (A1, C1)", esperado: "Total 4 POS distintos: 2 siguen en falla, 2 recuperados; lunes 3 y miércoles 2 en falla",
}, async () => {
  const r = await api.get("gestor", `/api/pos/informe-semanal?semana=${semana}`);
  assert.equal(r.status, 200);
  const s = r.body.resumen;
  assert.equal(s.total, 4);
  assert.equal(s.siguenEnFalla, 2);
  assert.equal(s.recuperados, 2);
  assert.equal(s.total, s.siguenEnFalla + s.recuperados);
  const dia = (iso) => r.body.porDia.find((d) => d.fecha === iso)?.enFalla;
  assert.equal(dia(semana), 3);
  assert.equal(dia(masDias(semana, 2)), 2);
  return `Total ${s.total} = ${s.siguenEnFalla} siguen + ${s.recuperados} recuperados · lunes ${dia(semana)} · miércoles ${dia(masDias(semana, 2))}`;
});

caso("I3-02", {
  requisito: "CU12 / RF17", descripcion: "El total por coordinador suma el total general",
  datos: "Mismo informe de I3-01", esperado: "La suma de la columna total por coordinador es igual al total (4)",
}, async () => {
  const r = await api.get("gestor", `/api/pos/informe-semanal?semana=${semana}`);
  const suma = r.body.porCoordinador.reduce((s, g) => s + g.total, 0);
  assert.equal(suma, r.body.resumen.total);
  return `${r.body.porCoordinador.map((g) => `${g.coordinador}: ${g.total}`).join(" · ")} = ${suma}`;
});

caso("I3-03", {
  requisito: "CU12 / RF18", descripcion: "Subgerencia consulta el informe de todo el país (su zona es solo para administrar personas)",
  datos: "Subgerente de la Zona 1 abre el mismo informe", esperado: "Total 4, igual al del gestor",
}, async () => {
  const r = await api.get("subgerencia", `/api/pos/informe-semanal?semana=${semana}`);
  assert.equal(r.status, 200);
  assert.equal(r.body.resumen.total, 4);
  return `${r.status} · total ${r.body.resumen.total}`;
});

caso("I3-04", {
  requisito: "CU12 / RF18", descripcion: "El analista no abre el informe semanal",
  datos: "Analista ATN pide el informe", esperado: "403",
}, async () => {
  const r = await api.get("analista", `/api/pos/informe-semanal?semana=${semana}`);
  assert.equal(r.status, 403);
  return resp(r);
});

caso("I3-05", {
  requisito: "CU12", descripcion: "No se pide el informe de una semana que no ha empezado",
  datos: "Semana dentro de 14 días", esperado: "400",
}, async () => {
  const futura = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
  const r = await api.get("gestor", `/api/pos/informe-semanal?semana=${futura}`);
  assert.equal(r.status, 400);
  return resp(r);
});

// ---------- Informe diario por correo ----------
caso("I3-06", {
  requisito: "CU12", descripcion: "Vista previa del informe de la mañana con % inoperativo por regional",
  datos: "Corte del miércoles (primero del día)", esperado: "200; tipo mañana, asunto del informe y destinatarios por rol",
}, async () => {
  const r = await api.get("gestor", `/api/pos/correo/${corte2}`);
  assert.equal(r.status, 200);
  assert.equal(r.body.tipo, "manana");
  assert.ok(r.body.asunto);
  assert.ok(r.body.destinatarios.total >= 3);
  return `${r.status} · ${r.body.tipo} · "${r.body.asunto}" · ${r.body.destinatarios.total} destinatarios`;
});

caso("I3-07", {
  requisito: "CU12", descripcion: "El informe de la mañana exige la gráfica",
  datos: "Enviar sin imagen", esperado: "400",
}, async () => {
  const r = await api.post("gestor", `/api/pos/correo/${corte2}/enviar`, { saludo: "Buenos días" });
  assert.equal(r.status, 400);
  return resp(r);
});

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
caso("I3-08", {
  requisito: "CU12", descripcion: "Si el correo falla, no queda registrado como enviado",
  datos: "Enviar con gráfica y sin servidor de correo disponible", esperado: "502 y ningún registro de envío (se puede reintentar)",
}, async () => {
  process.env.SMTP_PORT = "1"; // puerto cerrado: el envío falla
  const r = await api.post("gestor", `/api/pos/correo/${corte2}/enviar`, { saludo: "Buenos días", imagen: PNG });
  assert.equal(r.status, 502);
  assert.equal(await prisma.envioInformePos.count({ where: { corteId: corte2 } }), 0);
  return `${resp(r)} · registros de envío: 0`;
});

caso("I3-09", {
  requisito: "CU12", descripcion: "No se envía dos veces el informe del mismo corte",
  datos: "Corte con un envío ya registrado", esperado: "409",
}, async () => {
  const gestor = await prisma.usuario.findFirst({ where: { rol: "gestor", esAdmin: false } });
  await prisma.envioInformePos.create({ data: { corteId: corte1, tipo: "manana", asunto: "x", saludo: "x", destinatarios: 1, enviadoPorId: gestor.id } });
  const r = await api.post("gestor", `/api/pos/correo/${corte1}/enviar`, { saludo: "Buenos días", imagen: PNG });
  assert.equal(r.status, 409);
  return resp(r);
});

// ---------- CU02 Maestro de tiendas ----------
let conDireccion;
caso("I3-10", {
  requisito: "CU02 / RF20", descripcion: "Carga de TiendasSAP: nuevas, cambios de estado, traslados y errores",
  datos: "5 filas: tienda nueva (6A03), cambio de estado a CT, traslado del mismo CLIENTE a otro código, código inválido y dirección distinta", esperado: "1 nueva, 1 traslado con su historial, 1 error, 1 dirección por confirmar (sin cambiarla)",
}, async () => {
  const [t1, t2, t3] = await prisma.tienda.findMany({ where: { cliente: { startsWith: "99" } }, orderBy: { id: "asc" }, skip: 6, take: 3 });
  conDireccion = t3;
  await prisma.tienda.update({ where: { id: t3.id }, data: { direccion: "CL 10 # 20 - 30" } });
  const otroCentro = await prisma.centro.findUnique({ where: { codigo: "6A13" } });
  const nuevoCodigo = `${otroCentro.codigo}8001`;
  const filas = [
    { fila: 2, codigo: "6A038002", cliente: "88001", estado: "AC", apertura: "2026-11-01", nombre: "Tienda Nueva Prueba" },
    { fila: 3, codigo: t1.codigoTienda, cliente: t1.cliente, estado: "CT", nombre: t1.nombre },
    { fila: 4, codigo: t2.codigoTienda, cliente: t2.cliente, estado: "CE", nombre: t2.nombre },
    { fila: 5, codigo: nuevoCodigo, cliente: t2.cliente, estado: "AC", nombre: t2.nombre },
    { fila: 6, codigo: "MAL", cliente: "1", estado: "AC" },
    { fila: 7, codigo: t3.codigoTienda, cliente: t3.cliente, estado: "AC", nombre: t3.nombre, direccion: "KR 99 # 1 - 1" },
  ];
  const r = await api.post("gestor", "/api/tiendas/sap", { archivo: "TiendasSAP.xlsx", filas });
  assert.equal(r.status, 200);
  assert.equal(r.body.nuevas, 1);
  assert.equal(r.body.trasladadas, 1);
  assert.equal(r.body.cambiosEstado, 1);
  assert.equal(r.body.errores, 1);
  assert.equal(r.body.direccionesPorConfirmar, 1);
  const t2Ahora = await prisma.tienda.findUnique({ where: { id: t2.id } });
  assert.equal(t2Ahora.codigoTienda, nuevoCodigo);
  assert.equal(await prisma.trasladoTienda.count({ where: { tiendaId: t2.id } }), 1);
  assert.equal((await prisma.tienda.findUnique({ where: { id: t3.id } })).direccion, "CL 10 # 20 - 30");
  return `${r.body.nuevas} nueva · ${r.body.cambiosEstado} cambio de estado · ${r.body.trasladadas} traslado (${t2.codigoTienda} → ${nuevoCodigo}) · ${r.body.errores} error · ${r.body.direccionesPorConfirmar} dirección por confirmar`;
});

caso("I3-11", {
  requisito: "CU02 / RF20", descripcion: "La dirección nueva solo se usa cuando el gestor la confirma",
  datos: "El gestor elige usar la dirección de SAP", esperado: "La tienda queda con KR 99 # 1 - 1",
}, async () => {
  const p = await prisma.ubicacionPorConfirmar.findFirst({ where: { tiendaId: conDireccion.id } });
  const r = await api.post("gestor", `/api/tiendas/ubicaciones/${p.id}`, { usar: "nueva" });
  assert.equal(r.status, 200);
  const t = await prisma.tienda.findUnique({ where: { id: conDireccion.id } });
  assert.equal(t.direccion, "KR 99 # 1 - 1");
  return `${r.status} · dirección ${t.direccion}`;
});

caso("I3-12", {
  requisito: "CU02 / RF20", descripcion: "Carga de BCT: puestos POS y coordenadas fuera de Colombia para revisar",
  datos: "2 filas: puestos 6 con coordenadas válidas y una con latitud 40 (fuera de Colombia)", esperado: "Puestos actualizados; 1 coordenada para revisar que no se guarda",
}, async () => {
  const [t1, t2] = await prisma.tienda.findMany({ where: { cliente: { startsWith: "99" } }, orderBy: { id: "asc" }, take: 2 });
  const r = await api.post("gestor", "/api/tiendas/bct", { archivo: "BCT.xlsx", filas: [
    { fila: 2, codigo: t1.codigoTienda, puestos: 6, departamento: "Antioquia", municipio: "Medellín", latitud: "6.2442", longitud: "-75.5812" },
    { fila: 3, codigo: t2.codigoTienda, puestos: 3, latitud: "40.4", longitud: "-3.7" },
  ] });
  assert.equal(r.status, 200);
  assert.equal(r.body.coordenadasParaRevisar, 1);
  const a = await prisma.tienda.findUnique({ where: { id: t1.id } });
  const b = await prisma.tienda.findUnique({ where: { id: t2.id } });
  assert.equal(a.puestosPos, 6);
  assert.equal(String(b.latitud), String(t2.latitud)); // la coordenada fuera de Colombia no reemplaza la que tenía
  return `${r.body.actualizadas} actualizadas · puestos ${a.puestosPos} · ${r.body.coordenadasParaRevisar} coordenada para revisar (no se guardó)`;
});

caso("I3-13", {
  requisito: "CU02 / RF18", descripcion: "Solo el gestor carga el maestro de tiendas",
  datos: "Coordinador intenta cargar TiendasSAP", esperado: "403",
}, async () => {
  const r = await api.post("coordinador", "/api/tiendas/sap", { filas: [{ fila: 2, codigo: "6A038003", cliente: "1", estado: "AC" }] });
  assert.equal(r.status, 403);
  return resp(r);
});

caso("I3-14", {
  requisito: "RF16 / RF18", descripcion: "La tabla de tiendas muestra solo las del alcance de cada persona",
  datos: "Analista ATN y gestor consultan la tabla de tiendas", esperado: "Analista: solo tiendas de ATN; gestor: todas",
}, async () => {
  const a = await api.get("analista", "/api/consulta-tiendas");
  const g = await api.get("gestor", "/api/consulta-tiendas");
  assert.equal(a.status, 200);
  assert.ok(a.body.length > 0 && a.body.every((t) => t.regional === "ATN"));
  assert.equal(g.body.length, await prisma.tienda.count());
  return `Analista ${a.body.length} (todas ATN) · gestor ${g.body.length}`;
});

// ---------- Preparación para el uso en el área ----------
caso("I3-15", {
  requisito: "RNF04", descripcion: "Cabeceras de seguridad en las respuestas",
  datos: "GET /api/salud", esperado: "X-Content-Type-Options nosniff, X-Frame-Options DENY y sin X-Powered-By",
}, async () => {
  const r = await request(app).get("/api/salud");
  assert.equal(r.headers["x-content-type-options"], "nosniff");
  assert.equal(r.headers["x-frame-options"], "DENY");
  assert.equal(r.headers["x-powered-by"], undefined);
  return "nosniff · DENY · sin X-Powered-By";
});

caso("I3-16", {
  requisito: "RNF04", descripcion: "Un cambio de rol aplica de inmediato sin volver a iniciar sesión",
  datos: "Token de subgerencia; luego su rol pasa a analista", esperado: "Informe semanal 200 antes y 403 después",
}, async () => {
  const antes = await api.get("subgerencia", `/api/pos/informe-semanal?semana=${semana}`);
  const u = await prisma.usuario.findFirst({ where: { rol: "subgerencia" } });
  await prisma.usuario.update({ where: { id: u.id }, data: { rol: "analista" } });
  const despues = await api.get("subgerencia", `/api/pos/informe-semanal?semana=${semana}`);
  await prisma.usuario.update({ where: { id: u.id }, data: { rol: "subgerencia" } });
  assert.equal(antes.status, 200);
  assert.equal(despues.status, 403);
  return `Antes ${antes.status} · después ${despues.status}`;
});

caso("I3-17", {
  requisito: "CU12 / RF06", descripcion: "Informe diario de la tarde: solucionadas, ya en la mañana, nuevas y tasa de solución",
  datos: "Miércoles 4:00 p. m.: se recupera A1, sigue C1 y entra B2 (la mañana tenía A1 y C1)",
  esperado: "Tipo tarde; mañana 2, solucionadas 1, ya en la mañana 1, nuevas 1, tarde 2, tasa de solución 50 %; hay serie de mañanas y de tardes",
}, async () => {
  const c = await api.post("gestor", "/api/pos/cortes", { fechaHora: `${masDias(semana, 2)}T21:00:00Z`, archivo: "miercoles-tarde.xlsx", filas: [
    { fila: 2, host: host(tC, 4), pos: 1, estado: "Offline" },
    { fila: 3, host: host(tB, 5), pos: 2, estado: "Defective" },
  ] });
  assert.equal(c.status, 201, resp(c));
  const r = await api.get("gestor", `/api/pos/correo/${c.body.corteId}`);
  const t = r.body.total;
  assert.equal(r.body.tipo, "tarde");
  assert.deepEqual([t.manana, t.solucionadas, t.yaEnManana, t.nuevas, t.inoperativos, t.tasaSolucion], [2, 1, 1, 1, 2, 50]);
  const suma = (k) => r.body.porCoordinador.reduce((s, g) => s + g[k], 0);
  assert.deepEqual([suma("solucionadas"), suma("yaEnManana"), suma("nuevas")], [1, 1, 1]);
  assert.ok(r.body.graficaManana.barras.length >= 1 && r.body.graficaTarde.barras.length >= 1);
  return `mañana ${t.manana} → tarde ${t.inoperativos}: ${t.solucionadas} solucionada, ${t.yaEnManana} ya en la mañana, ${t.nuevas} nueva · tasa ${t.tasaSolucion} % · barras mañana ${r.body.graficaManana.barras.length}, tarde ${r.body.graficaTarde.barras.length}`;
});
