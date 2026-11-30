// Segundo incremento: activos y movimientos, despachos, POS en falla, administración delegada e invitados.
import { before, after } from "node:test";
import assert from "node:assert/strict";
import { prepararBase, cerrar, request, app, prisma, api, correoDe } from "./helpers.js";
import { matriz, resp } from "./caso.js";

const caso = matriz(2);
const hace = (dias, horas = 0) => new Date(Date.now() - dias * 86400000 - horas * 3600000);
const isoDia = (d) => d.toISOString().slice(0, 10);
let atn, tiendaAtn, tiendaAtn2, cediAtn, modelo, tiendaBos;

before(async () => {
  await prepararBase();
  atn = await prisma.regional.findUnique({ where: { abreviacion: "ATN" } });
  [tiendaAtn, tiendaAtn2] = await prisma.tienda.findMany({ where: { centro: { regionalId: atn.id } }, orderBy: { id: "asc" } });
  tiendaBos = await prisma.tienda.findFirst({ where: { centro: { regional: { abreviacion: "BOS" } } } });
  cediAtn = await prisma.sede.findFirst({ where: { regionalId: atn.id, tipo: "cedi" } });
  modelo = await prisma.modeloEquipo.findFirst({ where: { modelo: "TC15" } });
});
after(cerrar);

// ---------- CU04 Activos y movimientos ----------
let nuevoId;
caso("I2-01", {
  requisito: "CU04 / RF01", descripcion: "Registrar la entrada de un activo al CEDI",
  datos: "Analista ATN: serial ' tc15 prueba 01 ', modelo TC15, destino CEDI ATN, ticket REQ-1001", esperado: "201; el serial queda TC15PRUEBA01, en bodega, con su movimiento de entrada",
}, async () => {
  const r = await api.post("analista", "/api/activos", {
    serial: " tc15 prueba 01 ", modeloId: modelo.id, destino: { sedeId: cediAtn.id }, ticket: "REQ-1001", fecha: isoDia(hace(5)),
  });
  assert.equal(r.status, 201);
  nuevoId = r.body.id;
  const a = await prisma.activo.findUnique({ where: { id: nuevoId }, include: { movimientos: true } });
  assert.equal(a.serial, "TC15PRUEBA01");
  assert.equal(a.estado, "bodega");
  assert.equal(a.movimientos.length, 1);
  assert.equal(a.movimientos[0].tipo, "entrada");
  return `${r.status} · ${a.serial} · ${a.estado} · 1 movimiento de entrada`;
});

caso("I2-02", {
  requisito: "CU04 / RF02", descripcion: "Rechazar un serial que ya existe",
  datos: "Mismo serial escrito 'tc15prueba01'", esperado: "409 que dice dónde está registrado (CEDI ATN)",
}, async () => {
  const r = await api.post("analista", "/api/activos", { serial: "tc15prueba01", modeloId: modelo.id, destino: { sedeId: cediAtn.id }, ticket: "REQ-1", fecha: isoDia(hace(5)) });
  assert.equal(r.status, 409);
  assert.match(r.body.error, /CEDI ATN/);
  return resp(r);
});

caso("I2-03", {
  requisito: "CU04 / RF01", descripcion: "Rechazar un IMEI que no tiene 15 dígitos",
  datos: "IMEI '1234'", esperado: "400",
}, async () => {
  const r = await api.post("analista", "/api/activos", { serial: "IMEIMALO01", imei: "1234", modeloId: modelo.id, destino: { sedeId: cediAtn.id }, ticket: "REQ-1" });
  assert.equal(r.status, 400);
  return resp(r);
});

caso("I2-04", {
  requisito: "CU04 / RF18", descripcion: "Un analista no registra entradas en una regional que no es suya",
  datos: "Analista ATN con destino una tienda de BOS", esperado: "403",
}, async () => {
  const r = await api.post("analista", "/api/activos", { serial: "OTRAREG001", modeloId: modelo.id, destino: { tiendaId: tiendaBos.id }, ticket: "REQ-1" });
  assert.equal(r.status, 403);
  return resp(r);
});

caso("I2-05", {
  requisito: "CU04 / RF04", descripcion: "Asignar el activo a una tienda",
  datos: "Asignación del activo de I2-01 a una tienda de ATN, ticket REQ-1002", esperado: "201; el activo queda asignado en la tienda y con 2 movimientos",
}, async () => {
  const r = await api.post("analista", `/api/activos/${nuevoId}/movimientos`, { tipo: "asignacion", destino: { tiendaId: tiendaAtn.id }, ticket: "REQ-1002", fecha: isoDia(hace(4)) });
  assert.equal(r.status, 201);
  const a = await prisma.activo.findUnique({ where: { id: nuevoId }, include: { movimientos: true } });
  assert.equal(a.estado, "asignado");
  assert.equal(a.tiendaId, tiendaAtn.id);
  return `${r.status} · ${a.estado} en ${tiendaAtn.codigoTienda} · ${a.movimientos.length} movimientos`;
});

caso("I2-06", {
  requisito: "CU04 / RF04", descripcion: "No se puede asignar un activo que ya está asignado",
  datos: "Segunda asignación del mismo activo", esperado: "400 (la asignación solo sale de bodega)",
}, async () => {
  const r = await api.post("analista", `/api/activos/${nuevoId}/movimientos`, { tipo: "asignacion", destino: { tiendaId: tiendaAtn2.id }, ticket: "REQ-1" });
  assert.equal(r.status, 400);
  return resp(r);
});

caso("I2-07", {
  requisito: "CU04 / RF04", descripcion: "Trasladar a otra tienda guarda origen y destino",
  datos: "Traslado a la segunda tienda de ATN", esperado: "201; el movimiento tiene tienda de origen y de destino",
}, async () => {
  const r = await api.post("analista", `/api/activos/${nuevoId}/movimientos`, { tipo: "traslado", destino: { tiendaId: tiendaAtn2.id }, ticket: "REQ-1003", fecha: isoDia(hace(3)) });
  assert.equal(r.status, 201);
  const m = await prisma.movimiento.findFirst({ where: { activoId: nuevoId, tipo: "traslado" } });
  assert.equal(m.tiendaOrigenId, tiendaAtn.id);
  assert.equal(m.tiendaDestinoId, tiendaAtn2.id);
  return `${r.status} · origen ${tiendaAtn.codigoTienda} → destino ${tiendaAtn2.codigoTienda}`;
});

caso("I2-08", {
  requisito: "CU04 / RF04", descripcion: "No se registra un movimiento con fecha anterior al último",
  datos: "Retiro con fecha de hace 10 días (el último movimiento es de hace 3)", esperado: "400",
}, async () => {
  const r = await api.post("analista", `/api/activos/${nuevoId}/movimientos`, { tipo: "retiro", fecha: isoDia(hace(10)), ticket: "REQ-1" });
  assert.equal(r.status, 400);
  return resp(r);
});

caso("I2-09", {
  requisito: "CU04 / RN03", descripcion: "Movimiento sin ticket",
  datos: "Envío a reparación sin ticket y entrada sin ticket", esperado: "400 en los dos: todo movimiento exige ticket (RN03)",
}, async () => {
  const mov = await api.post("analista", `/api/activos/${nuevoId}/movimientos`, { tipo: "envio_reparacion" });
  const entrada = await api.post("analista", "/api/activos", { serial: "SINTICKET01", modeloId: modelo.id, destino: { sedeId: cediAtn.id } });
  assert.equal(mov.status, 400, `La API respondió ${mov.status}: acepta movimientos sin ticket`);
  assert.equal(entrada.status, 400);
  return `Movimiento ${resp(mov)} · entrada ${entrada.status}`;
});

caso("I2-10", {
  requisito: "CU04 / RF18", descripcion: "Subgerencia consulta activos pero no registra movimientos",
  datos: "Subgerente intenta un traslado", esperado: "403",
}, async () => {
  const r = await api.post("subgerencia", `/api/activos/${nuevoId}/movimientos`, { tipo: "traslado", destino: { tiendaId: tiendaAtn.id }, ticket: "REQ-1" });
  assert.equal(r.status, 403);
  return resp(r);
});

// ---------- Despachos ----------
const filasDespacho = (guia, seriales) => seriales.map((serial, i) => ({ fila: i + 2, regional: "ATN", guia, fecha: isoDia(hace(2)), tipo: "PDA", modelo: "TC15", serial }));
caso("I2-11", {
  requisito: "Despachos / RF02", descripcion: "La vista previa marca seriales repetidos sin guardar nada",
  datos: "3 filas: un serial nuevo, uno que ya es activo (TC15PRUEBA01) y uno repetido en el mismo archivo", esperado: "200 con errores en las filas 3 y 4; no se crea ningún despacho",
}, async () => {
  const antes = await prisma.despacho.count(); // los datos de prueba traen despachos de compras ya recibidos
  const r = await api.post("gestor", "/api/despachos/vista-previa", { origen: "mayorista", filas: filasDespacho("GUIA-001", ["DESP0001", "TC15PRUEBA01", "DESP0001"]) });
  assert.equal(r.status, 200);
  const conError = r.body.filas.filter((f) => f.errores.length).map((f) => f.fila);
  assert.ok(conError.includes(3));
  assert.ok(conError.length >= 2);
  assert.equal(await prisma.despacho.count(), antes);
  return `${r.status} · filas con error: ${conError.join(", ")} · ${r.body.filas.flatMap((f) => f.errores).join("; ")}`;
});

caso("I2-12", {
  requisito: "Despachos", descripcion: "Importar no guarda nada si hay errores",
  datos: "Las mismas 3 filas de I2-11", esperado: "400 y 0 despachos",
}, async () => {
  const antes = await prisma.despacho.count();
  const r = await api.post("gestor", "/api/despachos/importar", { origen: "mayorista", filas: filasDespacho("GUIA-001", ["DESP0001", "TC15PRUEBA01", "DESP0001"]) });
  assert.equal(r.status, 400);
  assert.equal(await prisma.despacho.count(), antes);
  return `${resp(r)} · despachos: 0`;
});

let itemOk, itemMalo;
caso("I2-13", {
  requisito: "Despachos", descripcion: "Importar un despacho válido avisa a la regional",
  datos: "2 seriales nuevos con la guía GUIA-002 hacia ATN", esperado: "201; 1 despacho con 2 equipos pendientes y notificación al analista de ATN",
}, async () => {
  const r = await api.post("gestor", "/api/despachos/importar", { origen: "mayorista", filas: filasDespacho("GUIA-002", ["DESP0002", "DESP0003"]) });
  assert.equal(r.status, 201);
  [itemOk, itemMalo] = await prisma.despachoItem.findMany({ where: { serial: { in: ["DESP0002", "DESP0003"] } }, orderBy: { id: "asc" } });
  const aviso = await prisma.notificacion.count({ where: { usuario: { correo: correoDe("analista") }, titulo: { contains: "Despacho" } } });
  assert.equal(aviso, 1);
  return `${r.status} · ${r.body.despachos} despacho, ${r.body.equipos} equipos · aviso al analista`;
});

caso("I2-14", {
  requisito: "Despachos / CU04", descripcion: "Confirmar la recepción crea el activo en el CEDI",
  datos: "Analista ATN recibe DESP0002 con la checklist completa", esperado: "Estado recibido; nuevo activo en bodega con movimiento de entrada",
}, async () => {
  const r = await api.post("analista", `/api/despachos/items/${itemOk.id}/recepcion`, { llego: true, sinDanos: true, funciona: true, accesoriosCompletos: true, fecha: isoDia(hace(1)) });
  assert.equal(r.status, 200);
  const a = await prisma.activo.findUnique({ where: { serial: "DESP0002" }, include: { movimientos: true } });
  assert.equal(a.estado, "bodega");
  assert.equal(a.movimientos[0].tipo, "entrada");
  return `${r.body.estado} · activo ${a.serial} en bodega · entrada registrada`;
});

caso("I2-15", {
  requisito: "Despachos", descripcion: "Un equipo dañado no crea activo y avisa a los gestores",
  datos: "DESP0003 llega sin la checklist completa y con observación", esperado: "Estado danado; no se crea activo; aviso a los gestores",
}, async () => {
  const r = await api.post("analista", `/api/despachos/items/${itemMalo.id}/recepcion`, { llego: true, sinDanos: false, funciona: true, accesoriosCompletos: true, observaciones: "Pantalla rota", fecha: isoDia(hace(1)) });
  assert.equal(r.status, 200);
  assert.equal(r.body.estado, "danado");
  assert.equal(await prisma.activo.count({ where: { serial: "DESP0003" } }), 0);
  const avisos = await prisma.notificacion.count({ where: { titulo: { contains: "dañado" } } });
  assert.ok(avisos >= 1);
  return `${r.body.estado} · sin activo · ${avisos} aviso(s)`;
});

// ---------- CU08 / CU10 POS en falla ----------
const host = (t, n = 1) => `${10000 + n}-${t.codigoTienda}-10.0.0.${n}-TIENDA`;
let tCerrada, tTemporal;
caso("I2-16", {
  requisito: "CU08 / RF06 / RN04", descripcion: "Primer corte: POS nuevos, tienda cerrada excluida y temporal con alerta",
  datos: "Corte de hace 3 días: 2 POS de una tienda AC, 1 de una tienda CE y 1 de una CT", esperado: "201; 3 POS en falla (nuevos), 1 tienda cerrada excluida, 1 tienda temporal",
}, async () => {
  const tiendas = await prisma.tienda.findMany({ where: { cliente: { startsWith: "99" } }, orderBy: { id: "asc" }, take: 3, skip: 4 });
  [tCerrada, tTemporal] = [tiendas[1], tiendas[2]];
  await prisma.tienda.update({ where: { id: tCerrada.id }, data: { estado: "CE" } });
  await prisma.tienda.update({ where: { id: tTemporal.id }, data: { estado: "CT" } });
  const filas = [
    { fila: 2, host: host(tiendaAtn, 1), pos: 1, estado: "Defective" },
    { fila: 3, host: host(tiendaAtn, 2), pos: 2, estado: "Offline" },
    { fila: 4, host: host(tCerrada), pos: 1, estado: "Defective" },
    { fila: 5, host: host(tTemporal), pos: 1, estado: "Offline" },
  ];
  const r = await api.post("gestor", "/api/pos/cortes", { fechaHora: hace(3).toISOString(), archivo: "corte-1.xlsx", filas });
  assert.equal(r.status, 201);
  const s = r.body.resumen;
  assert.equal(s.nuevos, 3);
  assert.equal(s.tiendasCerradas, 1);
  assert.equal(s.tiendasTemporales, 1);
  return `${r.status} · ${s.enFalla} en falla · ${s.nuevos} nuevos · ${s.tiendasCerradas} cerrada excluida · ${s.tiendasTemporales} temporal`;
});

caso("I2-17", {
  requisito: "CU08 / RF06", descripcion: "Segundo corte: clasifica persistentes, recuperados y nuevos",
  datos: "Corte de hace 1 día: sigue el POS 1, se recupera el POS 2, entra el POS 3", esperado: "1 persistente, 2 recuperados (POS 2 y el de la tienda CT), 1 nuevo",
}, async () => {
  const filas = [
    { fila: 2, host: host(tiendaAtn, 1), pos: 1, estado: "Defective" },
    { fila: 3, host: host(tiendaAtn, 3), pos: 3, estado: "Defective" },
  ];
  const r = await api.post("gestor", "/api/pos/cortes", { fechaHora: hace(1).toISOString(), archivo: "corte-2.xlsx", filas });
  assert.equal(r.status, 201);
  const s = r.body.resumen;
  assert.deepEqual([s.persistentes, s.recuperados, s.nuevos], [1, 2, 1]);
  return `${s.persistentes} persistente · ${s.recuperados} recuperados · ${s.nuevos} nuevo`;
});

caso("I2-18", {
  requisito: "CU08", descripcion: "No se acepta un corte anterior al último",
  datos: "Corte con fecha de hace 2 días", esperado: "400",
}, async () => {
  const r = await api.post("gestor", "/api/pos/cortes", { fechaHora: hace(2).toISOString(), filas: [{ fila: 2, host: host(tiendaAtn, 1), pos: 1, estado: "Defective" }] });
  assert.equal(r.status, 400);
  return resp(r);
});

caso("I2-19", {
  requisito: "CU08", descripcion: "Filas con errores impiden guardar el corte",
  datos: "Fila sin código de tienda en el Host y fila con Status 'Online'", esperado: "400 con 2 errores; no se crea el corte",
}, async () => {
  const antes = await prisma.cortePos.count();
  const r = await api.post("gestor", "/api/pos/cortes", { fechaHora: new Date(Date.now() - 3600000).toISOString(), filas: [
    { fila: 2, host: "SIN-CODIGO", pos: 1, estado: "Defective" },
    { fila: 3, host: host(tiendaAtn, 1), pos: 1, estado: "Online" },
  ] });
  assert.equal(r.status, 400);
  assert.equal(await prisma.cortePos.count(), antes);
  return `${resp(r)} · ${r.body.errores?.length} errores`;
});

caso("I2-20", {
  requisito: "CU10 / RF07 / RN05 / RF08", descripcion: "Lista de POS en falla con días desde la primera aparición y coordinador",
  datos: "Gestor consulta las novedades abiertas", esperado: "El POS 1 lleva 3 días; el coordinador es el de ATN",
}, async () => {
  const r = await api.get("gestor", "/api/pos/novedades");
  assert.equal(r.status, 200);
  const pos1 = r.body.find((n) => n.pos === 1 && n.tienda.startsWith(tiendaAtn.codigoTienda));
  assert.equal(pos1.dias, 3);
  assert.match(String(pos1.coordinador), /Coordinador Pruebas/);
  return `${r.body.length} abiertas · POS 1: ${pos1.dias} días · coordinador ${pos1.coordinador}`;
});

caso("I2-21", {
  requisito: "CU10 / RN03", descripcion: "La novedad exige causa y ticket",
  datos: "Analista ATN guarda la novedad sin ticket y luego con ticket", esperado: "400 sin ticket; 200 con causa y ticket",
}, async () => {
  const n = await prisma.novedadPos.findFirst({ where: { abierta: true, tiendaId: tiendaAtn.id, pos: 1 } });
  const sin = await api.patch("analista", `/api/pos/novedades/${n.id}`, { causa: "Falla de disco" });
  const con = await api.patch("analista", `/api/pos/novedades/${n.id}`, { causa: "Falla de disco", ticket: "inc-2001" });
  assert.equal(sin.status, 400);
  assert.equal(con.status, 200);
  const guardada = await prisma.novedadPos.findUnique({ where: { id: n.id } });
  assert.equal(guardada.ticket, "INC-2001");
  return `Sin ticket: ${resp(sin)} · con ticket: ${con.status} (${guardada.ticket})`;
});

caso("I2-22", {
  requisito: "CU10 / RF18", descripcion: "Un analista no ve ni edita POS de otra regional",
  datos: "Analista BOS intenta editar una novedad de ATN", esperado: "404",
}, async () => {
  const n = await prisma.novedadPos.findFirst({ where: { tiendaId: tiendaAtn.id } });
  const r = await api.patch("analistaBos", `/api/pos/novedades/${n.id}`, { causa: "x", ticket: "INC-1" });
  assert.equal(r.status, 404);
  return resp(r);
});

// ---------- CU01 Administración delegada (Mi equipo) ----------
let nuevoAnalista;
caso("I2-23", {
  requisito: "CU01 / RN07", descripcion: "El coordinador agrega un analista en una de sus regionales",
  datos: "Coordinador (ATN, ATS) crea un analista en ATS", esperado: "201 con contraseña temporal; queda en el historial",
}, async () => {
  const r = await api.post("coordinador", "/api/equipo", { nombre: "Analista Nuevo", correo: "analista.nuevo@superm.example", cargo: "Analista IT Regional • Sistemas", rol: "analista", regionales: ["ATS"] });
  assert.equal(r.status, 201);
  nuevoAnalista = r.body.usuario.id;
  const h = await prisma.historialUsuario.count({ where: { usuarioId: nuevoAnalista, accion: "creado" } });
  assert.equal(h, 1);
  return `${r.status} · contraseña temporal de ${r.body.passwordTemporal.length} caracteres · historial: creado`;
});

caso("I2-24", {
  requisito: "CU01 / RN07", descripcion: "El coordinador no asigna regionales fuera de su alcance",
  datos: "Coordinador crea un analista en BOS", esperado: "403",
}, async () => {
  const r = await api.post("coordinador", "/api/equipo", { nombre: "Otro", correo: "otro@superm.example", cargo: "Analista IT Regional • Sistemas", rol: "analista", regionales: ["BOS"] });
  assert.equal(r.status, 403);
  return resp(r);
});

caso("I2-25", {
  requisito: "CU01 / RN07", descripcion: "El coordinador no crea roles superiores",
  datos: "Coordinador intenta crear un gestor", esperado: "403",
}, async () => {
  const r = await api.post("coordinador", "/api/equipo", { nombre: "Gestor X", correo: "gx@superm.example", cargo: "x", rol: "gestor" });
  assert.equal(r.status, 403);
  return resp(r);
});

caso("I2-26", {
  requisito: "CU01 / RN07", descripcion: "Un analista pertenece a una sola regional",
  datos: "Gestor crea un analista con ATN y ATS", esperado: "400",
}, async () => {
  const r = await api.post("gestor", "/api/equipo", { nombre: "Doble", correo: "doble@superm.example", cargo: "Analista IT Regional • Sistemas", rol: "analista", regionales: ["ATN", "ATS"] });
  assert.equal(r.status, 400);
  return resp(r);
});

caso("I2-27", {
  requisito: "CU01", descripcion: "Suspender con fecha de regreso impide entrar y queda en el historial",
  datos: "Coordinador suspende al analista de I2-23 hasta dentro de 10 días", esperado: "200; el login responde 403; historial 'inactivado temporalmente'",
}, async () => {
  await prisma.usuario.update({ where: { id: nuevoAnalista }, data: { passwordHash: (await prisma.usuario.findUnique({ where: { correo: correoDe("analista") } })).passwordHash, debeCambiarPassword: false } });
  const r = await api.post("coordinador", `/api/equipo/${nuevoAnalista}/suspender`, { hasta: isoDia(new Date(Date.now() + 10 * 86400000)) });
  assert.equal(r.status, 200);
  const { CLAVE } = await import("./helpers.js");
  const login = await request(app).post("/api/auth/login").send({ correo: "analista.nuevo@superm.example", password: CLAVE });
  assert.equal(login.status, 403);
  const h = await prisma.historialUsuario.findFirst({ where: { usuarioId: nuevoAnalista }, orderBy: { id: "desc" } });
  return `${r.status} · login ${resp(login)} · historial: ${h.accion}`;
});

caso("I2-28", {
  requisito: "CU01 / RN07", descripcion: "El coordinador no ve personas de otras regionales",
  datos: "Coordinador intenta suspender al analista de BOS", esperado: "404",
}, async () => {
  const bos = await prisma.usuario.findUnique({ where: { correo: correoDe("analistaBos") } });
  const r = await api.post("coordinador", `/api/equipo/${bos.id}/suspender`, {});
  assert.equal(r.status, 404);
  return resp(r);
});

// ---------- Invitados ----------
caso("I2-29", {
  requisito: "CU01", descripcion: "Solo subgerencia autoriza invitados",
  datos: "Gestor y subgerente intentan autorizar un invitado", esperado: "Gestor 403; subgerente 201",
}, async () => {
  const datos = { nombre: "Invitado Nuevo", correo: "invitado.nuevo@superm.example", cargo: (await import("../src/lib/cargos.js")).CARGOS.invitado[0] };
  const g = await api.post("gestor", "/api/invitados", datos);
  const s = await api.post("subgerencia", "/api/invitados", datos);
  assert.equal(g.status, 403);
  assert.equal(s.status, 201);
  return `Gestor ${resp(g)} · subgerente ${s.status}`;
});

caso("I2-30", {
  requisito: "CU01 / RNF04", descripcion: "El invitado entra con el código de un solo uso",
  datos: "Código 123456 vigente (simula el correo) usado dos veces", esperado: "Primera vez 200 con rol invitado; segunda 401",
}, async () => {
  const { cifrarCodigo } = await import("../src/lib/codigo.js");
  const u = await prisma.usuario.findUnique({ where: { correo: "invitado.nuevo@superm.example" } });
  await prisma.codigoIngreso.create({ data: { usuarioId: u.id, codigoHash: await cifrarCodigo("123456"), expira: new Date(Date.now() + 600000) } });
  const uno = await request(app).post("/api/auth/invitado/ingresar").send({ correo: u.correo, codigo: "123456" });
  const dos = await request(app).post("/api/auth/invitado/ingresar").send({ correo: u.correo, codigo: "123456" });
  assert.equal(uno.status, 200);
  assert.equal(uno.body.usuario.rol, "invitado");
  assert.equal(dos.status, 401);
  return `Primera ${uno.status} (rol ${uno.body.usuario.rol}) · segunda ${resp(dos)}`;
});

caso("I2-31", {
  requisito: "RF04 / RF18", descripcion: "Lista de activos bajo el buscador, según el alcance del usuario",
  datos: "Gestor (nacional) y coordinador ATN/ATS piden la lista; filtros por estado y página 2",
  esperado: "Gestor ve todos los no retirados; coordinador solo activos de ATN y ATS; el filtro de estado y la paginación de 25 responden igual que la base",
}, async () => {
  const g = await api.get("gestor", "/api/activos");
  const c = await api.get("coordinador", "/api/activos?pagina=1");
  const b = await api.get("gestor", "/api/activos?estado=bodega&pagina=2");
  const x = await api.get("gestor", "/api/activos?estado=perdido");
  assert.deepEqual([g.status, c.status, b.status, x.status], [200, 200, 200, 400]);
  assert.equal(g.body.total, await prisma.activo.count({ where: { estado: { not: "retirado" } } }));
  assert.ok(g.body.activos.length <= 25);
  const ids = (await prisma.regional.findMany({ where: { abreviacion: { in: ["ATN", "ATS"] } } })).map((r) => r.id);
  assert.equal(c.body.total, await prisma.activo.count({ where: { estado: { not: "retirado" }, regionalId: { in: ids } } }));
  assert.ok(c.body.activos.every((a) => ["ATN", "ATS"].includes(a.regional?.abreviacion)));
  const enBodega = await prisma.activo.count({ where: { estado: "bodega" } });
  assert.equal(b.body.total, enBodega);
  assert.equal(b.body.activos.length, Math.max(0, Math.min(25, enBodega - 25)));
  return `gestor ${g.body.total} activos · coordinador ${c.body.total} (ATN y ATS) · en bodega ${b.body.total}, página 2 con ${b.body.activos.length} · estado no válido ${resp(x)}`;
});
