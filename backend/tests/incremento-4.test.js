// Cuarto incremento: solicitudes de celulares (CU05): solicitud, revisión de la gestora, lote semanal,
// alistamiento y despacho de Colaboración TI, y recepción en la regional.
import { before, after } from "node:test";
import assert from "node:assert/strict";
import { prepararBase, cerrar, prisma, api, correoDe } from "./helpers.js";
import { matriz, resp } from "./caso.js";

const caso = matriz(4);
let atn, jefeTienda, solicitud, otra, lote;
const garantia = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);

const completa = (extra = {}) => ({
  regionalId: atn.id, usuarioCorreo: "usuario.ficticio@superm.example", cargoId: jefeTienda.id, ticket: "REQ-5001",
  tipo: "ingreso", soportes: ["correo_da", "solicitud_th", "ok_dr"], ...extra,
});

before(async () => {
  await prepararBase();
  atn = await prisma.regional.findUnique({ where: { abreviacion: "ATN" } });
  jefeTienda = await prisma.cargoEmpresa.findFirst({ where: { nombre: "Jefe de tienda" } });
});
after(cerrar);

// ---------- Solicitud del regional ----------
caso("I4-01", {
  requisito: "CU05 / RF09", descripcion: "El analista guarda una solicitud a medias como borrador",
  datos: "Solo el correo del usuario y el tipo ingreso", esperado: "201 en borrador, con la lista de lo que falta",
}, async () => {
  const r = await api.post("analista", "/api/celulares", { usuarioCorreo: "usuario.ficticio@superm.example", tipo: "ingreso" });
  assert.equal(r.status, 201);
  assert.equal(r.body.estado, "borrador");
  assert.ok(r.body.faltantes.length > 0);
  solicitud = r.body.id;
  return `${r.status} · ${r.body.estado} · falta: ${r.body.faltantes.join(", ")}`;
});

caso("I4-02", {
  requisito: "CU05 / RF09 / RN03", descripcion: "No se envía una solicitud incompleta (sin ticket ni soportes)",
  datos: "Enviar el borrador de I4-01", esperado: "400 con la lista de faltantes (incluye Ticket y Soportes)",
}, async () => {
  const r = await api.post("analista", `/api/celulares/${solicitud}/enviar`);
  assert.equal(r.status, 400);
  assert.ok(r.body.faltantes.includes("Ticket"));
  assert.ok(r.body.faltantes.some((f) => f.startsWith("Soportes")));
  return resp(r);
});

caso("I4-03", {
  requisito: "CU05 / RF09", descripcion: "Los soportes dependen del tipo de solicitud",
  datos: "Tipo hurto/pérdida con los soportes de ingreso", esperado: "Falta el soporte de la denuncia (FUNC) y los datos del equipo anterior",
}, async () => {
  const r = await api.put("analista", `/api/celulares/${solicitud}`, completa({ tipo: "hurto_perdida" }));
  assert.equal(r.status, 200);
  assert.ok(r.body.soportesLista.some((s) => s.clave === "fiscalia"));
  assert.ok(r.body.faltantes.some((f) => f.startsWith("Soportes")));
  assert.ok(r.body.faltantes.includes("Serial del equipo anterior"));
  return `Soportes de hurto: ${r.body.soportesLista.length} · falta: ${r.body.faltantes.join(", ")}`;
});

caso("I4-04", {
  requisito: "CU05 / RF18", descripcion: "El analista no pide celulares para otra regional",
  datos: "Analista ATN con la regional BOS", esperado: "403",
}, async () => {
  const bos = await prisma.regional.findUnique({ where: { abreviacion: "BOS" } });
  const r = await api.post("analista", "/api/celulares", completa({ regionalId: bos.id }));
  assert.equal(r.status, 403);
  return resp(r);
});

caso("I4-05", {
  requisito: "CU05 / RF09", descripcion: "Enviar una solicitud completa",
  datos: "Tipo ingreso con regional, usuario, cargo de la lista, ticket y los 3 soportes", esperado: "200 en estado enviada",
}, async () => {
  await api.put("analista", `/api/celulares/${solicitud}`, completa());
  const r = await api.post("analista", `/api/celulares/${solicitud}/enviar`);
  assert.equal(r.status, 200);
  assert.equal(r.body.estado, "enviada");
  return `${r.status} · ${r.body.estado}`;
});

caso("I4-06", {
  requisito: "CU05 / Protección de datos", descripcion: "La cédula solo la ven completa quien la diligencia, la gestora y Colaboración TI",
  datos: "Solicitud con activación de SIM y cédula 1234567890; la consulta el coordinador de ATN", esperado: "Coordinador ve ****7890; gestora ve la cédula completa",
}, async () => {
  const r = await api.post("analista", "/api/celulares", completa({ activaSim: true, tipoActivacion: "nueva", cedula: "1234567890", iccid: "8957123456789012345" }));
  otra = r.body.id;
  const c = await api.get("coordinador", `/api/celulares/${otra}`);
  const g = await api.get("gestor", `/api/celulares/${otra}`);
  assert.equal(c.body.cedula, "****7890");
  assert.equal(g.body.cedula, "1234567890");
  return `Coordinador ${c.body.cedula} · gestora ${g.body.cedula}`;
});

// ---------- Revisión de la gestora ----------
caso("I4-07", {
  requisito: "CU05", descripcion: "La gestora no aprueba sin revisar los soportes",
  datos: "Aprobar la solicitud enviada sin marcar las revisiones", esperado: "400 con lo que falta revisar",
}, async () => {
  const r = await api.post("gestor", `/api/celulares/${solicitud}/aprobar`);
  assert.equal(r.status, 400);
  return resp(r);
});

caso("I4-08", {
  requisito: "CU05 / RF18", descripcion: "Solo la gestora revisa las solicitudes",
  datos: "El coordinador intenta aprobar", esperado: "403",
}, async () => {
  const r = await api.post("coordinador", `/api/celulares/${solicitud}/aprobar`);
  assert.equal(r.status, 403);
  return resp(r);
});

caso("I4-09", {
  requisito: "CU05", descripcion: "Un cargo nuevo debe crearse antes de aprobar",
  datos: "Solicitud enviada con cargo nuevo 'Cargo inventado' y revisiones completas", esperado: "400 que pide crear el cargo",
}, async () => {
  const n = await api.post("analista", "/api/celulares", completa({ cargoId: undefined, cargoNuevo: true, cargo: "Cargo inventado", ticket: "REQ-5003" }));
  await api.post("analista", `/api/celulares/${n.body.id}/enviar`);
  for (const clave of ["correo_da", "solicitud", "ok_dr"]) await api.put("gestor", `/api/celulares/${n.body.id}/verificacion`, { clave, valor: true });
  const r = await api.post("gestor", `/api/celulares/${n.body.id}/aprobar`);
  assert.equal(r.status, 400);
  assert.match(r.body.error, /nuevo/);
  return resp(r);
});

caso("I4-10", {
  requisito: "CU05", descripcion: "Denegar exige motivo y avisa al regional",
  datos: "La gestora deniega la solicitud de la cédula sin motivo y luego con 'Ticket incorrecto'", esperado: "400 sin motivo; 200 denegada con aviso en la campana del analista",
}, async () => {
  await api.post("analista", `/api/celulares/${otra}/enviar`);
  const sin = await api.post("gestor", `/api/celulares/${otra}/denegar`, {});
  const con = await api.post("gestor", `/api/celulares/${otra}/denegar`, { motivo: "Ticket incorrecto" });
  assert.equal(sin.status, 400);
  assert.equal(con.status, 200);
  assert.equal(con.body.estado, "denegada");
  const avisos = await prisma.notificacion.count({ where: { usuario: { correo: correoDe("analista") } } });
  assert.ok(avisos >= 1);
  return `Sin motivo ${resp(sin)} · con motivo ${con.body.estado} · ${avisos} aviso(s) al analista`;
});

caso("I4-11", {
  requisito: "CU05", descripcion: "Aprobar con todas las revisiones",
  datos: "Las 3 revisiones de ingreso marcadas", esperado: "200 aprobada",
}, async () => {
  for (const clave of ["correo_da", "solicitud", "ok_dr"]) await api.put("gestor", `/api/celulares/${solicitud}/verificacion`, { clave, valor: true });
  const r = await api.post("gestor", `/api/celulares/${solicitud}/aprobar`);
  assert.equal(r.status, 200);
  assert.equal(r.body.estado, "aprobada");
  return `${r.status} · ${r.body.estado}`;
});

caso("I4-12", {
  requisito: "CU05", descripcion: "El lote semanal toma las aprobadas antes del cierre y avisa a Colaboración TI",
  datos: "Solicitud aprobada con envío de la semana pasada", esperado: "201 con 1 solicitud en lote y aviso a Colaboración TI",
}, async () => {
  await prisma.solicitudCelular.update({ where: { id: solicitud }, data: { fechaEnvio: new Date(Date.now() - 8 * 86400000) } });
  const r = await api.post("gestor", "/api/celulares/lotes");
  assert.equal(r.status, 201);
  assert.equal(r.body.total, 1);
  lote = r.body.id;
  const aviso = await prisma.notificacion.count({ where: { usuario: { rol: "colaboracion_ti" }, titulo: { contains: "celulares" } } });
  assert.equal(aviso, 1);
  return `${r.status} · "${r.body.nombre}" · ${r.body.total} solicitud · aviso a Colaboración TI`;
});

// ---------- Colaboración TI ----------
caso("I4-13", {
  requisito: "CU05 / RF10", descripcion: "El modelo alistado debe ser de la gama del cargo",
  datos: "Jefe de tienda (gama media) con el modelo NOVA ULTRA 9 (premium)", esperado: "400",
}, async () => {
  for (const clave of ["correo_da", "solicitud", "ok_dr"]) await api.put("colaboracion", `/api/celulares/${solicitud}/verificacion-ti`, { clave, valor: true });
  const r = await api.put("colaboracion", `/api/celulares/${solicitud}/alistar`, { modelo: "NOVA ULTRA 9", serial: "CEL0001", imei: "356789012345678", finGarantia: garantia });
  assert.equal(r.status, 400);
  return resp(r);
});

caso("I4-14", {
  requisito: "CU05 / RF02", descripcion: "No se alista un IMEI que ya es de un activo",
  datos: "IMEI de un celular que ya existe en los datos de prueba", esperado: "400",
}, async () => {
  const existente = await prisma.activo.findFirst({ where: { imei: { not: null } } });
  const r = await api.put("colaboracion", `/api/celulares/${solicitud}/alistar`, { modelo: "NOVA 6", serial: "CEL0001", imei: existente.imei, finGarantia: garantia });
  assert.equal(r.status, 400);
  return resp(r);
});

caso("I4-15", {
  requisito: "CU05 / RF10", descripcion: "Alistar el celular con modelo de la gama, serial, IMEI y garantía",
  datos: "NOVA 6 (media), serial CEL0001, IMEI 356789012345678", esperado: "200; la solicitud queda alistada",
}, async () => {
  const r = await api.put("colaboracion", `/api/celulares/${solicitud}/alistar`, { modelo: "NOVA 6", serial: "cel 0001", imei: "356789012345678", finGarantia: garantia });
  assert.equal(r.status, 200);
  assert.equal(r.body.alistado, true);
  assert.equal(r.body.serialNuevo, "CEL0001");
  return `${r.status} · alistado · serial ${r.body.serialNuevo}`;
});

let despachoId;
caso("I4-16", {
  requisito: "CU05 / RF10", descripcion: "Despachar la regional con una guía crea el despacho",
  datos: "Lote de I4-12, regional ATN, guía GUIA-CEL-01", esperado: "200; 1 celular despachado y 1 equipo pendiente en Despachos con su IMEI",
}, async () => {
  const r = await api.post("colaboracion", `/api/celulares/lotes/${lote}/despachar`, { regionalId: atn.id, guia: "guia-cel-01" });
  assert.equal(r.status, 200);
  assert.equal(r.body.despachados, 1);
  despachoId = r.body.despachoId;
  const item = await prisma.despachoItem.findFirst({ where: { despachoId } });
  assert.equal(item.imei, "356789012345678");
  assert.equal(item.estado, "pendiente");
  return `${r.status} · ${r.body.despachados} despachado · guía ${r.body.guia} · ítem pendiente con IMEI`;
});

caso("I4-17", {
  requisito: "CU05 / RF11", descripcion: "La recepción en la regional crea el activo con su IMEI",
  datos: "Analista ATN recibe el celular con la checklist completa", esperado: "Activo CEL0001 en bodega con IMEI 356789012345678; la solicitud muestra el ítem recibido",
}, async () => {
  const item = await prisma.despachoItem.findFirst({ where: { despachoId } });
  const r = await api.post("analista", `/api/despachos/items/${item.id}/recepcion`, { llego: true, sinDanos: true, funciona: true, accesoriosCompletos: true });
  assert.equal(r.status, 200);
  const a = await prisma.activo.findUnique({ where: { serial: "CEL0001" } });
  assert.equal(a.imei, "356789012345678");
  const s = await api.get("analista", `/api/celulares/${solicitud}`);
  assert.equal(s.body.despachoItem.estado, "recibido");
  return `Activo ${a.serial} · IMEI ${a.imei} · ${a.estado} · solicitud: ${s.body.estado}, ítem ${s.body.despachoItem.estado}`;
});

caso("I4-18", {
  requisito: "CU05 / RF18", descripcion: "Colaboración TI solo entra a sus módulos",
  datos: "Colaboración TI consulta POS en falla", esperado: "403",
}, async () => {
  const r = await api.get("colaboracion", "/api/pos/novedades");
  assert.equal(r.status, 403);
  return resp(r);
});

caso("I4-19", {
  requisito: "CU05 / RF10", descripcion: "Aprobadas por revisión semanal: lunes, o martes si el lunes es festivo",
  datos: "Festivos de Colombia 2026; envío el 13 de noviembre (el lunes 16 es festivo) y el 20 de noviembre; consulta de aprobadas de la gestora",
  esperado: "16 nov festivo → revisión del martes 17; 20 nov → lunes 23; las aprobadas llegan agrupadas por esa fecha, de la más reciente a la más antigua",
}, async () => {
  const { esFestivo, revisionDe } = await import("../src/lib/festivos.js");
  assert.ok(esFestivo(new Date("2026-11-16T00:00:00Z")) && esFestivo(new Date("2026-04-03T00:00:00Z")) && !esFestivo(new Date("2026-11-23T00:00:00Z")));
  assert.equal(revisionDe(new Date("2026-11-13T20:00:00Z")).toISOString().slice(0, 10), "2026-11-17");
  assert.equal(revisionDe(new Date("2026-11-20T20:00:00Z")).toISOString().slice(0, 10), "2026-11-23");
  assert.equal(revisionDe(new Date("2026-11-23T04:59:00Z")).toISOString().slice(0, 10), "2026-11-23"); // domingo 11:59 p. m. en Colombia
  const r = await api.get("gestor", "/api/celulares/aprobadas");
  assert.equal(r.status, 200);
  assert.ok(r.body.every((g, i) => i === 0 || r.body[i - 1].fecha > g.fecha));
  assert.ok(r.body.flatMap((g) => g.solicitudes).every((s) => ["aprobada", "en_lote", "despachada"].includes(s.estado)));
  return `16 nov festivo → martes 17 · 20 nov → lunes 23 · ${r.body.length} revisión(es): ${r.body.map((g) => g.nombre).join("; ")}`;
});
