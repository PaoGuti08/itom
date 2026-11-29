// Primer incremento: base de datos, reglas de integridad, autenticación por rol y CU09 Consultar activo.
import { before, after } from "node:test";
import assert from "node:assert/strict";
import { prepararBase, cerrar, request, app, prisma, api, correoDe, CLAVE } from "./helpers.js";
import { matriz, resp } from "./caso.js";

const caso = matriz(1);
let activo; // un activo de los datos de prueba, con tienda
let modeloId;

before(async () => {
  await prepararBase();
  activo = await prisma.activo.findFirst({ where: { tiendaId: { not: null } }, include: { tienda: true }, orderBy: { id: "asc" } });
  modeloId = (await prisma.modeloEquipo.findFirst({ orderBy: { id: "asc" } })).id;
});
after(cerrar);

// ---------- Base de datos ----------
caso("I1-01", {
  requisito: "Modelo de datos", descripcion: "Las migraciones crean todas las tablas del modelo vigente",
  datos: "Base vacía + todas las migraciones de Prisma", esperado: "35 tablas en el esquema public (sin contar _prisma_migrations)",
}, async () => {
  const [{ n }] = await prisma.$queryRaw`SELECT count(*)::int AS n FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> '_prisma_migrations'`;
  assert.equal(n, 35);
  return `${n} tablas`;
});

// Solo se borran en cascada los registros que no tienen sentido sin su padre
const CASCADA_PERMITIDA = [
  "caso_backlog -> corte_backlog", "codigo_ingreso -> usuario", "despacho_item -> despacho", "detalle_corte -> corte_pos", "detalle_corte -> novedad_pos",
  "historial_usuario -> usuario", "ingreso -> usuario", "notificacion -> usuario", "usuario_regional -> usuario",
];
caso("I1-02", {
  requisito: "Integridad", descripcion: "Las llaves foráneas impiden borrar activos, tiendas, movimientos y catálogos con dependientes",
  datos: "Catálogo de PostgreSQL (pg_constraint)", esperado: "Solo 9 tablas hijas se borran en cascada con su padre; las demás son RESTRICT o SET NULL",
}, async () => {
  const filas = await prisma.$queryRaw`SELECT conrelid::regclass::text AS hija, confrelid::regclass::text AS padre, confdeltype::text AS tipo
    FROM pg_constraint WHERE contype = 'f' AND connamespace = 'public'::regnamespace`;
  const cascada = filas.filter((f) => f.tipo === "c").map((f) => `${f.hija} -> ${f.padre}`).sort();
  assert.deepEqual(cascada, CASCADA_PERMITIDA);
  const cuenta = (t) => filas.filter((f) => f.tipo === t).length;
  assert.equal(cuenta("r") + cuenta("a") + cuenta("n") + cascada.length, filas.length);
  return `${filas.length} llaves foráneas: ${cuenta("r") + cuenta("a")} RESTRICT, ${cuenta("n")} SET NULL y ${cascada.length} en cascada (tablas hijas)`;
});

caso("I1-02b", {
  requisito: "Integridad", descripcion: "No se puede borrar una tienda que tiene activos o historial",
  datos: "DELETE de una tienda de prueba con activos", esperado: "Error de llave foránea (23001 / 23503)",
}, async () => {
  await assert.rejects(prisma.tienda.delete({ where: { id: activo.tiendaId } }), (e) => ["P2003", "P2014"].includes(e.code) || /foreign key|restrict/i.test(e.message));
  const sigue = await prisma.tienda.count({ where: { id: activo.tiendaId } });
  assert.equal(sigue, 1);
  return "Rechazado: la tienda tiene activos; sigue en la base";
});

caso("I1-03", {
  requisito: "RN01", descripcion: "El disparador normaliza el serial aunque se inserte directo en SQL",
  datos: "INSERT con serial ' ab 12 cd '", esperado: "Se guarda AB12CD",
}, async () => {
  const [a] = await prisma.$queryRaw`INSERT INTO activo (serial, modelo_id, estado, actualizado_en)
    VALUES (' ab 12 cd ', ${modeloId}, 'bodega', now()) RETURNING serial`;
  assert.equal(a.serial, "AB12CD");
  return a.serial;
});

caso("I1-03b", {
  requisito: "RN01", descripcion: "Limitación conocida: un IMEI con espacios que pasa de 15 caracteres se rechaza en SQL directo",
  datos: "INSERT con IMEI '35 1234 5678 90123' (18 caracteres)", esperado: "Error 22001 (PostgreSQL valida el largo antes del disparador). Por la API no pasa: el servicio limpia el IMEI antes",
}, async () => {
  await assert.rejects(
    prisma.$executeRaw`INSERT INTO activo (serial, imei, modelo_id, estado, actualizado_en)
      VALUES ('IMEIESPACIOS', '35 1234 5678 90123', ${modeloId}, 'bodega', now())`,
    /22001/,
  );
  return "Rechazado con 22001 (limitación documentada)";
});

caso("I1-04", {
  requisito: "RN01", descripcion: "La base rechaza un serial repetido aunque venga escrito distinto",
  datos: "INSERT con serial 'ab12cd' (ya existe AB12CD)", esperado: "Error de unicidad (23505)",
}, async () => {
  await assert.rejects(
    prisma.$executeRaw`INSERT INTO activo (serial, modelo_id, estado, actualizado_en) VALUES ('ab12cd', ${modeloId}, 'bodega', now())`,
    (e) => /23505|unique/i.test(String(e.message) + String(e.meta?.code)),
  );
  return "Rechazado: violación de UNIQUE";
});

caso("I1-05", {
  requisito: "RN01", descripcion: "La base rechaza un IMEI que no tiene 15 dígitos",
  datos: "INSERT con IMEI '12345'", esperado: "Error de CHECK (ck_activo_imei_15_digitos)",
}, async () => {
  await assert.rejects(
    prisma.$executeRaw`INSERT INTO activo (serial, imei, modelo_id, estado, actualizado_en) VALUES ('IMEICORTO1', '12345', ${modeloId}, 'bodega', now())`,
    /ck_activo_imei_15_digitos/,
  );
  return "Rechazado por ck_activo_imei_15_digitos";
});

caso("I1-06", {
  requisito: "RN02", descripcion: "El disparador rechaza un movimiento sin entrada previa",
  datos: "Activo AB12CD sin movimientos + INSERT de un retiro", esperado: "Error ITOM_SIN_ENTRADA y no queda el movimiento",
}, async () => {
  const a = await prisma.activo.findUnique({ where: { serial: "AB12CD" } });
  const u = await prisma.usuario.findFirst({ where: { esAdmin: true } });
  await assert.rejects(
    prisma.$executeRaw`INSERT INTO movimiento (activo_id, tipo, fecha, usuario_id) VALUES (${a.id}, 'retiro', now(), ${u.id})`,
    /ITOM_SIN_ENTRADA/,
  );
  const n = await prisma.movimiento.count({ where: { activoId: a.id } });
  assert.equal(n, 0);
  return `Rechazado (ITOM_SIN_ENTRADA); movimientos del activo: ${n}`;
});

caso("I1-07", {
  requisito: "RN06 / RF12", descripcion: "La vista de candidatos a renovación lista solo los equipos fuera de garantía",
  datos: "50 activos ficticios con garantía de 3 años desde la compra (2019-2025)", esperado: "Solo activos no retirados con la garantía vencida",
}, async () => {
  const filas = await prisma.$queryRaw`SELECT * FROM v_candidatos_renovacion`;
  assert.ok(filas.length > 0);
  const hoy = new Date().toISOString().slice(0, 10);
  for (const f of filas) {
    assert.notEqual(f.estado, "retirado");
    assert.ok(f.fin_garantia && f.fin_garantia.toISOString().slice(0, 10) <= hoy);
  }
  return `${filas.length} candidatos, todos fuera de garantía`;
});

// ---------- Autenticación y roles ----------
caso("I1-08", {
  requisito: "RNF04", descripcion: "La contraseña se guarda como hash bcrypt, nunca en texto plano",
  datos: "Usuario gestor de prueba", esperado: "password_hash empieza por $2 y no contiene la contraseña",
}, async () => {
  const u = await prisma.usuario.findUnique({ where: { correo: correoDe("gestor") } });
  assert.match(u.passwordHash, /^\$2[aby]\$10\$/);
  assert.ok(!u.passwordHash.includes(CLAVE));
  return `Hash ${u.passwordHash.slice(0, 7)}… (60 caracteres)`;
});

caso("I1-09", {
  requisito: "RNF04", descripcion: "Inicio de sesión con la contraseña correcta",
  datos: "gestor@superm.example + contraseña de prueba", esperado: "200 con token JWT y rol gestor",
}, async () => {
  const r = await request(app).post("/api/auth/login").send({ correo: correoDe("gestor"), password: CLAVE });
  assert.equal(r.status, 200);
  assert.equal(r.body.token.split(".").length, 3);
  assert.equal(r.body.usuario.rol, "gestor");
  return `${r.status} · token JWT · rol ${r.body.usuario.rol}`;
});

caso("I1-10", {
  requisito: "RNF04", descripcion: "Contraseña incorrecta rechazada",
  datos: "gestor@superm.example + 'otra-clave'", esperado: "401",
}, async () => {
  const r = await request(app).post("/api/auth/login").send({ correo: correoDe("gestor"), password: "otra-clave" });
  assert.equal(r.status, 401);
  return resp(r);
});

caso("I1-11", {
  requisito: "RNF04", descripcion: "Petición sin token rechazada",
  datos: "GET /api/activos/buscar sin cabecera Authorization", esperado: "401",
}, async () => {
  const r = await request(app).get("/api/activos/buscar?q=ABC");
  assert.equal(r.status, 401);
  return resp(r);
});

caso("I1-12", {
  requisito: "RNF04", descripcion: "Límite de intentos fallidos bloquea el correo",
  datos: "6 intentos fallidos seguidos con analista@superm.example", esperado: "Los 5 primeros 401; el sexto 429 aunque la contraseña sea correcta",
}, async () => {
  const codigos = [];
  for (let i = 0; i < 5; i++) {
    codigos.push((await request(app).post("/api/auth/login").send({ correo: "bloqueo@superm.example", password: "mala" })).status);
  }
  const sexto = await request(app).post("/api/auth/login").send({ correo: "bloqueo@superm.example", password: "mala" });
  assert.deepEqual(codigos, [401, 401, 401, 401, 401]);
  assert.equal(sexto.status, 429);
  return `${codigos.join(", ")} → ${resp(sexto)}`;
});

caso("I1-13", {
  requisito: "RNF04", descripcion: "Un usuario desactivado pierde la sesión de inmediato",
  datos: "Token válido de analistaBos; luego activo = false", esperado: "401 en la siguiente petición",
}, async () => {
  const antes = await api.get("analistaBos", "/api/auth/yo");
  assert.equal(antes.status, 200);
  await prisma.usuario.update({ where: { correo: correoDe("analistaBos") }, data: { activo: false } });
  const despues = await api.get("analistaBos", "/api/auth/yo");
  await prisma.usuario.update({ where: { correo: correoDe("analistaBos") }, data: { activo: true } });
  assert.equal(despues.status, 401);
  return `Antes ${antes.status}; después ${resp(despues)}`;
});

caso("I1-14", {
  requisito: "RF18", descripcion: "Un invitado no puede entrar al módulo de activos",
  datos: "Token de rol invitado (firmado para la prueba)", esperado: "403",
}, async () => {
  const { firmarToken } = await import("../src/lib/auth.js");
  const u = await prisma.usuario.findUnique({ where: { correo: correoDe("invitado") } });
  const r = await request(app).get("/api/activos/buscar?q=ABC").set("Authorization", `Bearer ${firmarToken(u)}`);
  assert.equal(r.status, 403);
  return resp(r);
});

// ---------- CU09 Consultar activo ----------
caso("I1-15", {
  requisito: "CU09 / RF05", descripcion: "Buscar un activo por serial",
  datos: "Serial de un activo de prueba (gestor)", esperado: "200 con el activo, su modelo y su tienda",
}, async () => {
  const r = await api.get("gestor", `/api/activos/buscar?q=${activo.serial}`);
  assert.equal(r.status, 200);
  assert.equal(r.body[0].serial, activo.serial);
  assert.ok(r.body[0].modelo && r.body[0].tienda);
  return `${r.status} · ${r.body.length} resultado(s) · ${r.body[0].serial}`;
});

caso("I1-16", {
  requisito: "CU09 / RF05", descripcion: "Buscar sin importar mayúsculas",
  datos: "Serial escrito en minúsculas", esperado: "200 con el mismo activo",
}, async () => {
  const r = await api.get("gestor", `/api/activos/buscar?q=${activo.serial.toLowerCase()}`);
  assert.equal(r.status, 200);
  assert.equal(r.body[0].serial, activo.serial);
  return `${r.status} · ${r.body[0].serial}`;
});

caso("I1-17", {
  requisito: "CU09 / RF05", descripcion: "Buscar por código de tienda",
  datos: "Código de una tienda de prueba", esperado: "200 con todos los activos de esa tienda",
}, async () => {
  const r = await api.get("gestor", `/api/activos/buscar?q=${activo.tienda.codigoTienda}`);
  const enBase = await prisma.activo.count({ where: { tiendaId: activo.tiendaId } });
  assert.equal(r.status, 200);
  assert.equal(r.body.length, enBase);
  return `${r.status} · ${r.body.length} activos (en la base: ${enBase})`;
});

caso("I1-18", {
  requisito: "CU09 / RF05", descripcion: "Búsqueda sin resultados",
  datos: "Texto 'NOEXISTE999'", esperado: "200 con lista vacía",
}, async () => {
  const r = await api.get("gestor", "/api/activos/buscar?q=NOEXISTE999");
  assert.equal(r.status, 200);
  assert.equal(r.body.length, 0);
  return `${r.status} · 0 resultados`;
});

caso("I1-19", {
  requisito: "CU09 / RF05", descripcion: "Búsqueda con menos de 3 caracteres",
  datos: "Texto 'AB'", esperado: "400",
}, async () => {
  const r = await api.get("gestor", "/api/activos/buscar?q=AB");
  assert.equal(r.status, 400);
  return resp(r);
});

caso("I1-20", {
  requisito: "CU09 / RF18", descripcion: "El analista solo encuentra activos de su regional",
  datos: "Analista de ATN busca un serial de otra regional", esperado: "200 con lista vacía",
}, async () => {
  const atn = await prisma.regional.findUnique({ where: { abreviacion: "ATN" } });
  const otro = await prisma.activo.findFirst({ where: { regionalId: { not: atn.id }, observaciones: "Dato de prueba" } });
  const r = await api.get("analista", `/api/activos/buscar?q=${otro.serial}`);
  assert.equal(r.status, 200);
  assert.equal(r.body.length, 0);
  return `${r.status} · 0 resultados (el activo es de otra regional)`;
});

caso("I1-21", {
  requisito: "CU09 / RF05", descripcion: "Detalle del activo con historial de movimientos",
  datos: "GET /api/activos/:id de un activo de prueba", esperado: "200 con modelo, regional y movimientos en orden de fecha descendente",
}, async () => {
  const r = await api.get("gestor", `/api/activos/${activo.id}`);
  assert.equal(r.status, 200);
  const fechas = r.body.movimientos.map((m) => new Date(m.fecha).getTime());
  assert.ok(fechas.length >= 1);
  assert.deepEqual(fechas, [...fechas].sort((a, b) => b - a));
  return `${r.status} · ${fechas.length} movimientos en orden`;
});

caso("I1-22", {
  requisito: "RNF02", descripcion: "Tiempo de respuesta de la consulta por serial",
  datos: "10 búsquedas por serial con los datos de prueba", esperado: "Cada una en menos de 2 segundos",
}, async () => {
  const serials = (await prisma.activo.findMany({ take: 10, select: { serial: true } })).map((a) => a.serial);
  const tiempos = [];
  for (const s of serials) {
    const t = performance.now();
    const r = await api.get("gestor", `/api/activos/buscar?q=${s}`);
    tiempos.push(performance.now() - t);
    assert.equal(r.status, 200);
  }
  const max = Math.max(...tiempos);
  assert.ok(max < 2000);
  return `Mín ${Math.min(...tiempos).toFixed(0)} ms · máx ${max.toFixed(0)} ms`;
});
