// Séptimo incremento (entrega final): Compras. Solicitudes con ticket, revisión de la gestora por corte mensual, recepción por serial
// y entrega (CU05, RF09, RF10, RF11, RN01, RN03), con la renovación por obsolescencia dentro de Compras (RF12).
import { before, after } from "node:test";
import assert from "node:assert/strict";
import { prepararBase, cerrar, prisma, api } from "./helpers.js";
import { matriz, resp } from "./caso.js";
import { corteDe } from "../src/lib/compras.js";

const caso = matriz(7);
before(prepararBase);
after(cerrar);

const hoy = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
const hace = (dias) => new Date(Date.now() - dias * 86400000).toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
const SOP_INGRESO = ["correo_da", "solicitud_th", "ok_dr"];
let solicitud, kit, renovacion, serialNuevo, serialNuevo2;

async function equipoEnBodega(serial, tipo = "COMPUTADOR PORTATIL") {
  const modelo = await prisma.modeloEquipo.findFirst({ where: { tipo: { nombre: tipo } } });
  const cedi = await prisma.sede.findFirst({ where: { tipo: "cedi", regional: { abreviacion: "ATN" } } });
  const r = await api.post("gestor", "/api/activos", { serial, modeloId: modelo.id, destino: { sedeId: cedi.id }, ticket: "REQ-ENT-1", fecha: hace(2) });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
}

// ---------- Solicitudes (RF09, RN03) ----------
caso("I7-01", {
  requisito: "CU05 / RF09 / RN03", descripcion: "Una solicitud sin ticket no se guarda",
  datos: "Analista ATN; ingreso de un portátil sin ticket", esperado: "400 · El ticket es obligatorio; la base también lo rechaza",
}, async () => {
  const r = await api.post("analista", "/api/compras/solicitudes", { regional: "ATN", tipoEquipo: "COMPUTADOR PORTATIL", tipo: "ingreso", soportes: SOP_INGRESO, usuarioDestino: "nuevo.usuario@superm.example" });
  assert.equal(r.status, 400);
  await assert.rejects(prisma.$executeRawUnsafe(`INSERT INTO solicitud (ticket, regional_id, tipo_equipo_id, tipo, fecha, creado_por_id) SELECT ' ', 1, 1, 'ingreso', CURRENT_DATE, 1`));
  return `${resp(r)} · la base también lo rechaza (ck_solicitud_ticket)`;
});

caso("I7-02", {
  requisito: "CU05 / RF09", descripcion: "Registrar una solicitud de ingreso",
  datos: "Analista ATN; ticket «req-7001», 2 portátiles para un usuario nuevo", esperado: "201; estado abierta; ticket en mayúsculas",
}, async () => {
  const r = await api.post("analista", "/api/compras/solicitudes", { ticket: "req-7001", regional: "ATN", tipoEquipo: "COMPUTADOR PORTATIL", cantidad: 2, tipo: "ingreso", soportes: SOP_INGRESO, usuarioDestino: "nuevo.usuario@superm.example", cargo: "Analista" });
  assert.equal(r.status, 201);
  assert.equal(r.body.ticket, "REQ-7001");
  assert.equal(r.body.estado, "abierta");
  solicitud = r.body;
  return `${r.status} · ${r.body.ticket} ${r.body.tipoEquipo} x${r.body.cantidad} (${r.body.estado})`;
});

caso("I7-03", {
  requisito: "CU05 / RN03", descripcion: "El mismo ticket pide un kit, pero no dos veces el mismo tipo de equipo",
  datos: "REQ-7001 con una diadema (kit) y otra vez con portátil", esperado: "Diadema 201; portátil repetido 409",
}, async () => {
  const k = await api.post("analista", "/api/compras/solicitudes", { ticket: "REQ-7001", regional: "ATN", tipoEquipo: "DIADEMA", tipo: "ingreso", soportes: SOP_INGRESO, usuarioDestino: "nuevo.usuario@superm.example" });
  const rep = await api.post("analista", "/api/compras/solicitudes", { ticket: "REQ-7001", regional: "ATN", tipoEquipo: "COMPUTADOR PORTATIL", tipo: "ingreso", soportes: SOP_INGRESO, usuarioDestino: "otro@superm.example" });
  assert.equal(k.status, 201);
  assert.equal(rep.status, 409);
  kit = k.body;
  return `kit ${k.status} · repetido ${resp(rep)}`;
});

caso("I7-04", {
  requisito: "CU05 / RF09", descripcion: "Validaciones de la solicitud",
  datos: "Cantidad 0; sin tipo; regional ajena para el analista ATN (BOS); sin el soporte de la aprobación del DR; reemplazo sin equipo anterior y con un diagnóstico que no está en la lista",
  esperado: "400, 400, 403, 400, 400 y 400",
}, async () => {
  const base = { ticket: "REQ-7002", regional: "ATN", tipoEquipo: "MOUSE", tipo: "ingreso", deuda: true, soportes: SOP_INGRESO, usuarioDestino: "x@superm.example" };
  const a = await api.post("analista", "/api/compras/solicitudes", { ...base, cantidad: 0 });
  const b = await api.post("analista", "/api/compras/solicitudes", { ...base, tipo: undefined });
  const c = await api.post("analista", "/api/compras/solicitudes", { ...base, regional: "BOS" });
  const d = await api.post("analista", "/api/compras/solicitudes", { ...base, soportes: ["correo_da", "solicitud_th"] });
  const equipoAtn = await prisma.activo.findFirst({ where: { regional: { abreviacion: "ATN" }, estado: "asignado", solicitudesReemplazo: { none: {} } } });
  const reemplazo = { ...base, tipo: "reemplazo", soportes: ["correo_da", "solicitud_th", "ok_dr", "ubicacion_anteriores"] };
  const e = await api.post("analista", "/api/compras/solicitudes", { ...reemplazo, diagnostico: "No enciende" });
  const f = await api.post("analista", "/api/compras/solicitudes", { ...reemplazo, serialActual: equipoAtn.serial, diagnostico: "Está viejo" });
  assert.deepEqual([a.status, b.status, c.status, d.status, e.status, f.status], [400, 400, 403, 400, 400, 400]);
  return [resp(a), resp(b), resp(c), resp(d), resp(e), resp(f)].join(" | ");
});

// ---------- Renovación por obsolescencia (RF12, aparte de Compras: sin revisión) ----------
caso("I7-05", {
  requisito: "CU05 / CU06 / RF12", descripcion: "Solicitud de renovación por obsolescencia desde un candidato a renovación",
  datos: "Gestor; serial de un candidato a renovación sin solicitud abierta", esperado: "201 aprobada sin revisión; la regional, el responsable y el tipo salen del equipo actual; el candidato muestra el ticket",
}, async () => {
  const cand = (await api.get("gestor", "/api/renovacion")).body.candidatos.find((c) => !c.solicitud && c.estado === "asignado");
  const activo = await prisma.activo.findUnique({ where: { id: cand.id }, include: { modelo: { include: { tipo: true } } } });
  const r = await api.post("gestor", "/api/compras/solicitudes", { ticket: "REQ-7100", tipoEquipo: activo.modelo.tipo.nombre, tipo: "renovacion_obsolescencia", serialActual: cand.serial.toLowerCase(), diagnostico: "Lentitud" });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.equipoActual.serial, cand.serial);
  assert.equal(r.body.regional, cand.regional);
  assert.equal(r.body.estado, "aprobada");
  const otra = (await api.get("gestor", "/api/renovacion")).body.candidatos.find((c) => c.id === cand.id);
  assert.equal(otra.solicitud, "REQ-7100");
  renovacion = r.body;
  return `${r.status} ${r.body.estado} · ${r.body.ticket} renueva ${cand.serial} (${r.body.regional}) · en Renovación: ${otra.solicitud}`;
});

caso("I7-06", {
  requisito: "CU05 / RF12", descripcion: "Renovación sin equipo actual o con un equipo que ya está en otra solicitud",
  datos: "Renovación sin serial; renovación del mismo serial de I7-05", esperado: "400; 409",
}, async () => {
  const a = await api.post("gestor", "/api/compras/solicitudes", { ticket: "REQ-7101", regional: "ATN", tipoEquipo: "COMPUTADOR PORTATIL", tipo: "renovacion_obsolescencia", usuarioDestino: "x@superm.example" });
  const b = await api.post("gestor", "/api/compras/solicitudes", { ticket: "REQ-7102", tipoEquipo: renovacion.tipoEquipo, tipo: "renovacion_obsolescencia", serialActual: renovacion.equipoActual.serial });
  assert.deepEqual([a.status, b.status], [400, 409]);
  return `${resp(a)} | ${resp(b)}`;
});

// ---------- Revisión de la gestora (como los celulares, con corte mensual) ----------
caso("I7-07", {
  requisito: "CU05 / RF10", descripcion: "La gestora revisa (checks como en celulares) y aprueba; sin aprobar no se reciben equipos",
  datos: "REQ-7001 (portátiles, ingreso): recepción antes de aprobar; aprobar sin checks; marcar Correo DA, Solicitud TH y Aprobación; aprobar",
  esperado: "400; aparece en la revisión con 3 checks; 400 (falta revisar); 200 y estado aprobada",
}, async () => {
  const antes = await api.post("analista", `/api/compras/solicitudes/${solicitud.id}/recepciones`, { serial: "X", fecha: hoy() });
  assert.equal(antes.status, 400);
  const rev = await api.get("gestor", "/api/compras/revision");
  assert.equal(rev.status, 200);
  const enRevision = rev.body.solicitudes.find((x) => x.id === solicitud.id);
  assert.equal(enRevision?.estado, "abierta");
  assert.deepEqual(enRevision.verificacionesLista.map((v) => v.clave), ["correo_da", "solicitud", "ok_dr"]);
  const sinChecks = await api.post("gestor", `/api/compras/solicitudes/${solicitud.id}/aprobar`);
  assert.equal(sinChecks.status, 400);
  for (const clave of ["correo_da", "solicitud", "ok_dr"]) {
    const v = await api.put("gestor", `/api/compras/solicitudes/${solicitud.id}/verificacion`, { clave, valor: true });
    assert.equal(v.status, 200);
  }
  const r = await api.post("gestor", `/api/compras/solicitudes/${solicitud.id}/aprobar`);
  assert.equal(r.status, 200);
  assert.equal(r.body.estado, "aprobada");
  assert.ok(r.body.revisadaPor);
  const apr = await api.get("analista", "/api/compras/aprobadas");
  assert.ok(apr.body.some((c) => c.solicitudes.some((x) => x.id === solicitud.id)));
  return `${resp(antes)} | revisión ${rev.body.nombre} · sin checks ${resp(sinChecks)} · ${r.body.ticket} ${r.body.estado} por ${r.body.revisadaPor}`;
});

caso("I7-08", {
  requisito: "CU05 / RF10 / RF18", descripcion: "Denegar con motivo (avisa a quien la registró), corregir y enviar de nuevo, rol sin permiso y renovación sin revisión",
  datos: "El analista intenta aprobar la diadema REQ-7001; la gestora la deniega sin motivo y con «Faltan soportes en el ticket»; el analista la corrige (cargo y observaciones) sin un soporte y luego completa; la gestora intenta denegar la renovación REQ-7100",
  esperado: "403; 400; 200 denegada y notificación al creador; 400 sin el soporte; 200 abierta de nuevo con el cargo corregido; 400 y la renovación no aparece en la revisión",
}, async () => {
  const x = await api.post("analista", `/api/compras/solicitudes/${kit.id}/aprobar`);
  const a = await api.post("gestor", `/api/compras/solicitudes/${kit.id}/denegar`, {});
  const b = await api.post("gestor", `/api/compras/solicitudes/${kit.id}/denegar`, { motivo: "Faltan soportes en el ticket" });
  assert.deepEqual([x.status, a.status, b.status], [403, 400, 200]);
  assert.equal(b.body.estado, "denegada");
  const creador = await prisma.solicitud.findUnique({ where: { id: kit.id }, select: { creadoPorId: true } });
  const aviso = await prisma.notificacion.findFirst({ where: { usuarioId: creador.creadoPorId, titulo: "Solicitud de compra denegada" }, orderBy: { id: "desc" } });
  assert.ok(aviso?.mensaje.includes("REQ-7001"));
  const corregida = { ticket: "REQ-7001", regional: "ATN", tipoEquipo: "DIADEMA", tipo: "ingreso", usuarioDestino: "nuevo.usuario@superm.example", cargo: "Analista de ventas", observaciones: "Se adjuntó el OK del DR" };
  const sinSoporte = await api.put("analista", `/api/compras/solicitudes/${kit.id}`, { ...corregida, soportes: ["correo_da", "solicitud_th"] });
  assert.equal(sinSoporte.status, 400);
  const c = await api.put("analista", `/api/compras/solicitudes/${kit.id}`, { ...corregida, soportes: SOP_INGRESO });
  assert.equal(c.status, 200, JSON.stringify(c.body));
  assert.equal(c.body.estado, "abierta");
  assert.equal(c.body.cargo, "Analista de ventas");
  const d = await api.post("gestor", `/api/compras/solicitudes/${renovacion.id}/denegar`, { motivo: "Otro", comentario: "x" });
  assert.equal(d.status, 400);
  const rev = await api.get("gestor", "/api/compras/revision");
  assert.ok(!rev.body.solicitudes.some((s) => s.id === renovacion.id));
  return `${resp(x)} | ${resp(a)} | ${b.body.estado}: ${b.body.motivoDenegacion} · aviso enviado | sin soporte ${resp(sinSoporte)} · corregida: ${c.body.estado} (${c.body.cargo}) | renovación: ${resp(d)}`;
});

caso("I7-18", {
  requisito: "CU05 / RF10", descripcion: "Corte mensual de compras: día 15 a las 11:59 p. m. o el siguiente día hábil",
  datos: "15 dic 2026 (martes) 11:58 p. m. y 11:59:59 p. m.; 15 nov 2026 (domingo) → lunes 16; 15 may 2027 (sábado) → lunes 17",
  esperado: "Diciembre hasta el 15 a las 11:59 p. m.; después, enero; noviembre y mayo cierran el lunes",
}, () => {
  const col = (t) => new Date(`${t}-05:00`);
  assert.equal(corteDe(col("2026-12-15T23:58:00")).nombre, "Compra de diciembre 2026");
  assert.equal(corteDe(col("2026-12-16T00:00:00")).nombre, "Compra de enero 2027");
  assert.equal(corteDe(col("2026-11-16T23:59:00")).nombre, "Compra de noviembre 2026");
  assert.equal(corteDe(col("2026-11-17T00:00:00")).nombre, "Compra de diciembre 2026");
  assert.equal(corteDe(col("2027-05-17T23:59:00")).nombre, "Compra de mayo 2027");
  assert.equal(corteDe(col("2027-05-18T00:00:00")).nombre, "Compra de junio 2027");
  const fmt = (d) => d.toLocaleString("es-CO", { timeZone: "America/Bogota", dateStyle: "medium", timeStyle: "short" });
  return ["2026-12-01", "2026-11-01", "2027-05-01"].map((d) => `${corteDe(col(`${d}T12:00:00`)).nombre}: ${fmt(corteDe(col(`${d}T12:00:00`)).cierre)}`).join(" · ");
});

// ---------- Recepción por serial (RF10, RN01) ----------
caso("I7-09", {
  requisito: "CU05 / RF10", descripcion: "Recibir un equipo por serial",
  datos: "Portátil «PNUEVO7001» registrado antes en Activos (entrada al CEDI ATN, en bodega)", esperado: "201; 1 de 2 recibidos; la solicitud sigue aprobada",
}, async () => {
  serialNuevo = (await equipoEnBodega("PNUEVO7001")).serial;
  const r = await api.post("analista", `/api/compras/solicitudes/${solicitud.id}/recepciones`, { serial: "pnuevo7001", fecha: hoy() });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.recibidas, 1);
  assert.equal(r.body.estado, "aprobada");
  return `${r.status} · ${r.body.recibidas} de ${r.body.cantidad} recibidos · ${r.body.estado}`;
});

caso("I7-10", {
  requisito: "CU05 / RF10 / RN01", descripcion: "Recepción rechazada: serial no registrado, de otro tipo o ya recibido",
  datos: "Serial que no existe; un monitor en bodega; PNUEVO7001 otra vez", esperado: "400; 400; 409",
}, async () => {
  await equipoEnBodega("MONI7001", "MONITOR PC");
  const url = `/api/compras/solicitudes/${solicitud.id}/recepciones`;
  const a = await api.post("gestor", url, { serial: "NOEXISTE999" });
  const b = await api.post("gestor", url, { serial: "MONI7001" });
  const c = await api.post("gestor", url, { serial: serialNuevo });
  assert.deepEqual([a.status, b.status, c.status], [400, 400, 409]);
  return [resp(a), resp(b), resp(c)].join(" | ");
});

caso("I7-11", {
  requisito: "CU05 / RF10", descripcion: "Con todas las unidades recibidas la solicitud queda recibida",
  datos: "Segundo portátil PNUEVO7002", esperado: "201; 2 de 2; estado recibida",
}, async () => {
  serialNuevo2 = (await equipoEnBodega("PNUEVO7002")).serial;
  const r = await api.post("gestor", `/api/compras/solicitudes/${solicitud.id}/recepciones`, { serial: serialNuevo2 });
  assert.equal(r.status, 201);
  assert.equal(r.body.estado, "recibida");
  return `${r.body.recibidas} de ${r.body.cantidad} · ${r.body.estado}`;
});

// ---------- Entrega (RF11) ----------
caso("I7-12", {
  requisito: "CU05 / RF11 / RN02", descripcion: "Entregar un equipo crea la asignación con el ticket de la solicitud",
  datos: "Entrega de PNUEVO7001 hoy, acta pendiente", esperado: "Activo asignado al usuario de la solicitud; movimiento de asignación con ticket REQ-7001; la solicitud sigue recibida",
}, async () => {
  const e = (await api.get("gestor", `/api/compras/solicitudes/${solicitud.id}`)).body.entregas.find((x) => x.serial === serialNuevo);
  const r = await api.post("analista", `/api/compras/entregas/${e.id}/entregar`, { fecha: hoy() });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const a = await prisma.activo.findUnique({ where: { serial: serialNuevo }, include: { movimientos: { orderBy: { fecha: "desc" }, take: 1 } } });
  assert.equal(a.estado, "asignado");
  assert.equal(a.responsable, "nuevo.usuario@superm.example");
  assert.equal(a.movimientos[0].tipo, "asignacion");
  assert.equal(a.movimientos[0].ticket, "REQ-7001");
  assert.equal(r.body.estado, "recibida");
  return `${a.serial} ${a.estado} a ${a.responsable} · movimiento ${a.movimientos[0].tipo} ${a.movimientos[0].ticket} · solicitud ${r.body.estado}`;
});

caso("I7-13", {
  requisito: "CU05 / RF11", descripcion: "Con todas las unidades entregadas la solicitud se cierra; el acta se marca después",
  datos: "Entrega de PNUEVO7002 con acta firmada; luego acta de PNUEVO7001", esperado: "Estado cerrada; 2 entregadas; las dos actas firmadas",
}, async () => {
  const lista = (await api.get("gestor", `/api/compras/solicitudes/${solicitud.id}`)).body.entregas;
  const r = await api.post("gestor", `/api/compras/entregas/${lista.find((x) => x.serial === serialNuevo2).id}/entregar`, { fecha: hoy(), actaFirmada: true });
  assert.equal(r.body.estado, "cerrada");
  const acta = await api.patch("gestor", `/api/compras/entregas/${lista.find((x) => x.serial === serialNuevo).id}/acta`);
  assert.ok(acta.body.entregas.every((x) => x.actaFirmada));
  return `${r.body.estado} · ${r.body.entregadas} entregadas · actas ${acta.body.entregas.filter((x) => x.actaFirmada).length}/2`;
});

caso("I7-14", {
  requisito: "CU05 / RF11", descripcion: "Un equipo no se entrega dos veces",
  datos: "Entregar otra vez PNUEVO7001", esperado: "400",
}, async () => {
  const e = (await api.get("gestor", `/api/compras/solicitudes/${solicitud.id}`)).body.entregas[0];
  const r = await api.post("gestor", `/api/compras/entregas/${e.id}/entregar`, { fecha: hoy() });
  assert.equal(r.status, 400);
  return resp(r);
});

// ---------- Consulta, anulación y alcance ----------
caso("I7-15", {
  requisito: "CU05", descripcion: "Anular exige motivo y solo aplica sin equipos recibidos",
  datos: "Anular la renovación sin motivo y con motivo; anular REQ-7001 (cerrada)", esperado: "400; 200 anulada; 400",
}, async () => {
  const a = await api.post("gestor", `/api/compras/solicitudes/${renovacion.id}/anular`, {});
  const b = await api.post("gestor", `/api/compras/solicitudes/${renovacion.id}/anular`, { motivo: "El usuario se retiró" });
  const c = await api.post("gestor", `/api/compras/solicitudes/${solicitud.id}/anular`, { motivo: "Prueba" });
  assert.deepEqual([a.status, b.status, c.status], [400, 200, 400]);
  assert.equal(b.body.estado, "anulada");
  return `${resp(a)} | ${b.body.estado} | ${resp(c)}`;
});

caso("I7-16", {
  requisito: "CU05 / RF18", descripcion: "Cada rol ve las solicitudes de sus regionales; Colaboración TI no entra",
  datos: "Analista ATN; coordinador ATN y ATS; Colaboración TI", esperado: "Analista solo ATN; coordinador solo ATN y ATS; Colaboración 403",
}, async () => {
  const a = await api.get("analista", "/api/compras/solicitudes");
  const c = await api.get("coordinador", "/api/compras/solicitudes");
  const x = await api.get("colaboracion", "/api/compras/solicitudes");
  assert.ok(a.body.every((s) => s.regional === "ATN"));
  assert.ok(c.body.every((s) => ["ATN", "ATS"].includes(s.regional)));
  assert.equal(x.status, 403);
  return `analista ${a.body.length} (ATN) · coordinador ${c.body.length} (ATN/ATS) · colaboración ${resp(x)}`;
});

caso("I7-17", {
  requisito: "CU05 / CU11 / RF15", descripcion: "Indicadores I6 e I7 de compras en el tablero",
  datos: "Solicitudes ficticias y las de esta prueba", esperado: "I6 = 100 % (todas con ticket); I7 = unidades recibidas ÷ unidades aprobadas, igual a un cálculo en SQL",
}, async () => {
  const r = await api.get("gestor", "/api/indicadores");
  assert.equal(r.status, 200);
  const [{ unidades, recibidas }] = await prisma.$queryRaw`SELECT coalesce(sum(s.cantidad),0)::int AS unidades,
      (SELECT count(*)::int FROM entrega_solicitud e JOIN solicitud s2 ON s2.id = e.solicitud_id WHERE s2.estado IN ('aprobada', 'recibida', 'cerrada')) AS recibidas
    FROM solicitud s WHERE s.estado IN ('aprobada', 'recibida', 'cerrada')`;
  const c = r.body.compras;
  assert.equal(c.conTicket, 100);
  assert.equal(c.unidadesEnCompra, unidades);
  assert.equal(c.unidadesRecibidas, recibidas);
  return `I6 ${c.conTicket} % · I7 ${c.recepcion} % (${c.unidadesRecibidas} de ${c.unidadesEnCompra}) · ${c.abiertas} abiertas, ${c.renovacion} de renovación`;
});
