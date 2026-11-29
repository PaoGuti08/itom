// Sexto incremento (entrega final): Conectividad. Servicios por tienda y casos con ticket (CU07, RF13, RF14, RN03).
import { before, after } from "node:test";
import assert from "node:assert/strict";
import { prepararBase, cerrar, prisma, api } from "./helpers.js";
import { matriz, resp } from "./caso.js";
import { medirCaso } from "../src/routes/conectividad.js";

const caso = matriz(6);
before(prepararBase);
after(cerrar);

// Una tienda ficticia de ATN y una de BOS (para probar el alcance del analista)
const tiendaDe = async (abrev) =>
  (await prisma.tienda.findFirst({ where: { cliente: { startsWith: "99" }, centro: { regional: { abreviacion: abrev } } }, orderBy: { id: "asc" } })).codigoTienda;
const haceHoras = (h) => new Date(Date.now() - h * 3600000).toISOString();
let atn, bos, servicioId, casoId;

// ---------- Servicios (RF13) ----------
caso("I6-01", {
  requisito: "CU07 / RF13", descripcion: "Registrar un servicio de conectividad en una tienda",
  datos: "Gestor; tienda ficticia de ATN; Operador A; código «srv 777» en minúsculas; enlace de respaldo", esperado: "201; código guardado en mayúsculas; estado inicial en instalación",
}, async () => {
  atn = await tiendaDe("ATN");
  bos = await tiendaDe("BOS");
  const op = await prisma.operador.findUnique({ where: { nombre: "Operador A" } });
  const r = await api.post("gestor", "/api/conectividad/servicios", { tienda: atn, operadorId: op.id, idOperador: "srv-777", tipoEnlace: "respaldo", motivo: "migracion", contrato: "CT-9" });
  assert.equal(r.status, 201);
  assert.equal(r.body.idOperador, "SRV-777");
  assert.equal(r.body.estado, "en_instalacion");
  servicioId = r.body.id;
  return `${r.status} · ${r.body.operador} ${r.body.idOperador} en ${r.body.tienda.codigo} (${r.body.estado})`;
});

caso("I6-02", {
  requisito: "CU07 / RF13", descripcion: "El mismo código de servicio no se repite con el mismo operador",
  datos: "Otra tienda, mismo operador y código SRV-777", esperado: "409",
}, async () => {
  const op = await prisma.operador.findUnique({ where: { nombre: "Operador A" } });
  const r = await api.post("gestor", "/api/conectividad/servicios", { tienda: bos, operadorId: op.id, idOperador: "SRV-777" });
  assert.equal(r.status, 409);
  return resp(r);
});

caso("I6-03", {
  requisito: "CU07 / RF13", descripcion: "Datos obligatorios y valores válidos del servicio",
  datos: "Sin código; tipo de enlace «fibra»; tienda que no existe", esperado: "400 en los tres casos",
}, async () => {
  const op = await prisma.operador.findFirst();
  const a = await api.post("gestor", "/api/conectividad/servicios", { tienda: atn, operadorId: op.id });
  const b = await api.post("gestor", "/api/conectividad/servicios", { tienda: atn, operadorId: op.id, idOperador: "X1", tipoEnlace: "fibra" });
  const c = await api.post("gestor", "/api/conectividad/servicios", { tienda: "0000000", operadorId: op.id, idOperador: "X2" });
  assert.deepEqual([a.status, b.status, c.status], [400, 400, 400]);
  return [resp(a), resp(b), resp(c)].join(" | ");
});

caso("I6-04", {
  requisito: "CU07 / RF13", descripcion: "Activar y cancelar el servicio",
  datos: "Estado activo con fecha de instalación; luego cancelado sin fecha", esperado: "200; al cancelar queda la fecha de hoy",
}, async () => {
  const a = await api.put("gestor", `/api/conectividad/servicios/${servicioId}`, { estado: "activo", fechaInstalacion: "2026-10-01" });
  assert.equal(a.status, 200);
  const c = await api.put("gestor", `/api/conectividad/servicios/${servicioId}`, { estado: "cancelado" });
  assert.equal(c.status, 200);
  assert.ok(c.body.fechaCancelacion);
  // se deja activo para las pruebas siguientes
  await api.put("gestor", `/api/conectividad/servicios/${servicioId}`, { estado: "activo", fechaCancelacion: null });
  return `${a.body.estado} → ${c.body.estado} el ${c.body.fechaCancelacion.slice(0, 10)}`;
});

caso("I6-05", {
  requisito: "CU07 / RF18", descripcion: "El analista consulta solo los servicios de su regional y no registra",
  datos: "Analista ATN: consulta y luego intenta registrar", esperado: "Todos los servicios son de ATN; registrar responde 403",
}, async () => {
  const r = await api.get("analista", "/api/conectividad/servicios");
  assert.equal(r.status, 200);
  assert.ok(r.body.length > 0 && r.body.every((s) => s.tienda.regional === "ATN"));
  const p = await api.post("analista", "/api/conectividad/servicios", { tienda: atn, operadorId: 1, idOperador: "Z9" });
  assert.equal(p.status, 403);
  return `${r.body.length} servicios, todos ATN · registrar: ${resp(p)}`;
});

caso("I6-06", {
  requisito: "CU07 / RF18", descripcion: "Colaboración TI consulta Conectividad pero no registra; el invitado no entra",
  datos: "Usuario de Colaboración TI (nacional) e invitado", esperado: "Colaboración: 200 al consultar y 403 al registrar; invitado: 403",
}, async () => {
  const r = await api.get("colaboracion", "/api/conectividad/servicios");
  assert.equal(r.status, 200);
  const p = await api.post("colaboracion", "/api/conectividad/casos", { ticket: "TK-4999", tienda: atn, fechaApertura: haceHoras(1) });
  assert.equal(p.status, 403);
  const { firmarToken } = await import("../src/lib/auth.js");
  const { request, app } = await import("./helpers.js");
  const u = await prisma.usuario.findFirst({ where: { rol: "invitado" } });
  const i = await request(app).get("/api/conectividad/servicios").set("Authorization", `Bearer ${firmarToken(u)}`);
  assert.equal(i.status, 403);
  return `colaboración consulta ${r.body.length} servicios · registrar: ${resp(p)} · invitado: ${resp(i)}`;
});

// ---------- Casos (RF14, RN03) ----------
caso("I6-07", {
  requisito: "CU07 / RF14 / RN03", descripcion: "Un caso sin ticket se rechaza",
  datos: "Caso de la tienda ATN sin ticket", esperado: "400 · El ticket es obligatorio",
}, async () => {
  const r = await api.post("gestor", "/api/conectividad/casos", { tienda: atn, fechaApertura: haceHoras(3) });
  assert.equal(r.status, 400);
  // Y en la base: la columna ticket es obligatoria y no admite texto vacío
  await assert.rejects(prisma.$executeRawUnsafe(`INSERT INTO caso (ticket, tienda_id, fecha_apertura, creado_por_id) SELECT '  ', id, now(), 1 FROM tienda LIMIT 1`));
  return `${resp(r)} · la base también lo rechaza (ck_caso_ticket)`;
});

caso("I6-08", {
  requisito: "CU07 / RF14", descripcion: "Abrir un caso de conectividad sobre un servicio de la tienda",
  datos: "Ticket «tk-5001», falla hace 3 horas, servicio SRV-777", esperado: "201; estado abierto; ticket en mayúsculas; lleva unos 180 minutos",
}, async () => {
  const r = await api.post("gestor", "/api/conectividad/casos", { ticket: "tk-5001", tienda: atn, servicioId, tipoFalla: "Sin servicio", fechaApertura: haceHoras(3), conmutacion: true });
  assert.equal(r.status, 201);
  assert.equal(r.body.ticket, "TK-5001");
  assert.equal(r.body.estado, "abierto");
  assert.ok(Math.abs(r.body.minutos - 180) <= 1);
  casoId = r.body.id;
  return `${r.status} · ${r.body.ticket} ${r.body.estado}, ${r.body.minutos} min sin servicio`;
});

caso("I6-09", {
  requisito: "CU07 / RF14 / RN03", descripcion: "El ticket no se repite",
  datos: "Otro caso con el ticket TK-5001", esperado: "409",
}, async () => {
  const r = await api.post("gestor", "/api/conectividad/casos", { ticket: "TK-5001", tienda: bos, fechaApertura: haceHoras(1) });
  assert.equal(r.status, 409);
  return resp(r);
});

caso("I6-10", {
  requisito: "CU07 / RF14", descripcion: "El servicio del caso debe ser de la misma tienda",
  datos: "Caso de la tienda BOS con el servicio SRV-777 (de ATN)", esperado: "400",
}, async () => {
  const r = await api.post("gestor", "/api/conectividad/casos", { ticket: "TK-5002", tienda: bos, servicioId, fechaApertura: haceHoras(1) });
  assert.equal(r.status, 400);
  return resp(r);
});

caso("I6-11", {
  requisito: "CU07 / RF14", descripcion: "Registrar un avance del operador",
  datos: "Estado en validación del operador con el avance «Técnico en camino»", esperado: "200; guarda el avance y las horas sin avance vuelven a 0",
}, async () => {
  const r = await api.put("gestor", `/api/conectividad/casos/${casoId}`, { estado: "en_validacion_operador", avance: "Técnico en camino", idCasoOperador: "OP-1234" });
  assert.equal(r.status, 200);
  assert.equal(r.body.ultimoAvance, "Técnico en camino");
  assert.equal(r.body.horasSinAvance, 0);
  return `${r.body.estado} · «${r.body.ultimoAvance}» · ${r.body.horasSinAvance} h sin avance`;
});

caso("I6-12", {
  requisito: "CU07 / RF14", descripcion: "Cerrar el caso exige la fecha de restablecimiento y no puede ser anterior a la apertura",
  datos: "Cerrar sin fecha; cerrar con fecha anterior a la apertura", esperado: "400 en los dos casos",
}, async () => {
  const a = await api.put("gestor", `/api/conectividad/casos/${casoId}`, { estado: "cerrado" });
  const b = await api.put("gestor", `/api/conectividad/casos/${casoId}`, { estado: "cerrado", fechaCierre: haceHoras(5) });
  assert.deepEqual([a.status, b.status], [400, 400]);
  return `${resp(a)} | ${resp(b)}`;
});

caso("I6-13", {
  requisito: "CU07 / RF14", descripcion: "Cerrar el caso con causa raíz calcula la duración",
  datos: "Restablecido hace 1 hora (abrió hace 3); causa raíz «Fibra cortada»; validado por la tienda", esperado: "200; estado cerrado; 120 minutos de caída",
}, async () => {
  const r = await api.put("gestor", `/api/conectividad/casos/${casoId}`, { fechaCierre: haceHoras(1), causaRaiz: "Fibra cortada", validadoTienda: true });
  assert.equal(r.status, 200);
  assert.equal(r.body.estado, "cerrado");
  assert.ok(Math.abs(r.body.minutos - 120) <= 1);
  assert.equal(r.body.horasSinAvance, null);
  return `${r.body.estado} · ${r.body.minutos} min · ${r.body.causaRaiz}`;
});

caso("I6-14", {
  requisito: "CU07 / RF14", descripcion: "Consultar los casos abiertos con sus horas sin avance",
  datos: "abiertos=si (datos ficticios: un caso abierto cada tres tiendas)", esperado: "Solo casos no cerrados; cada uno con horas sin avance ≥ 0",
}, async () => {
  const r = await api.get("gestor", "/api/conectividad/casos?abiertos=si");
  assert.equal(r.status, 200);
  assert.ok(r.body.length > 0 && r.body.every((c) => c.estado !== "cerrado" && c.horasSinAvance >= 0));
  const [{ n }] = await prisma.$queryRaw`SELECT count(*)::int AS n FROM caso WHERE estado <> 'cerrado'`;
  assert.equal(r.body.length, n);
  return `${r.body.length} abiertos (en la base: ${n}); el más antiguo sin avance: ${Math.max(...r.body.map((c) => c.horasSinAvance))} h`;
});

caso("I6-15", {
  requisito: "CU07 / RF18", descripcion: "El analista ve solo los casos de su regional y no los registra",
  datos: "Analista ATN: consulta y luego intenta abrir un caso", esperado: "Todos los casos son de ATN; abrir responde 403",
}, async () => {
  const r = await api.get("analista", "/api/conectividad/casos");
  assert.ok(r.body.every((c) => c.tienda.regional === "ATN"));
  const p = await api.post("analista", "/api/conectividad/casos", { ticket: "TK-5003", tienda: atn, fechaApertura: haceHoras(1) });
  assert.equal(p.status, 403);
  return `${r.body.length} casos, todos ATN · abrir: ${resp(p)}`;
});

caso("I6-16", {
  requisito: "CU07 / RF15", descripcion: "Disponibilidad del mes por operador contra la meta de 99,7 %",
  datos: "Casos de conectividad del mes actual", esperado: "Meta 0,997 y máximo 129,6 minutos; los minutos caídos suman lo de los casos del mes",
}, async () => {
  const r = await api.get("gestor", "/api/conectividad/disponibilidad");
  assert.equal(r.status, 200);
  assert.equal(r.body.meta, 0.997);
  assert.equal(r.body.maxMinutos, 129.6);
  assert.ok(r.body.operadores.length > 0);
  return r.body.operadores.map((o) => `${o.operador}: ${o.minutosCaidos} min, ${o.incumplen} de ${o.serviciosConFalla} incumplen`).join(" · ");
});

caso("I6-17", {
  requisito: "CU07 / RF14", descripcion: "Cálculo de la duración y de las horas sin avance",
  datos: "Caso abierto hace 5 h con último avance hace 2 h; caso cerrado de 90 minutos", esperado: "300 min y 2 h sin avance; 90 min y sin horas de avance",
}, async () => {
  const ahora = new Date("2026-11-29T15:00:00Z");
  const abierto = medirCaso({ estado: "abierto", fechaApertura: new Date("2026-11-29T10:00:00Z"), fechaUltimoAvance: new Date("2026-11-29T13:00:00Z") }, ahora);
  const cerrado = medirCaso({ estado: "cerrado", fechaApertura: new Date("2026-11-29T10:00:00Z"), fechaCierre: new Date("2026-11-29T11:30:00Z") }, ahora);
  assert.deepEqual(abierto, { minutos: 300, horasSinAvance: 2 });
  assert.deepEqual(cerrado, { minutos: 90, horasSinAvance: null });
  return `abierto: ${abierto.minutos} min, ${abierto.horasSinAvance} h sin avance · cerrado: ${cerrado.minutos} min`;
});
