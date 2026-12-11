// Undécimo incremento (entrega final): importación de Intune con conciliación del inventario (RF03, CU03, RF05)
// y actas de entrega en PDF en los movimientos (RF21). Incluye las pruebas de desempeño de RNF02 y RNF03.
import { before, after } from "node:test";
import assert from "node:assert/strict";
import { prepararBase, cerrar, prisma, api, request, app, token } from "./helpers.js";
import { matriz, resp } from "./caso.js";

const caso = matriz(11);
before(prepararBase);
after(cerrar);

const hace = (dias) => new Date(Date.now() - dias * 86400000).toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
async function entrada(serial, { tipo = "COMPUTADOR PORTATIL", regional = "ATN", imei } = {}) {
  const modelo = await prisma.modeloEquipo.findFirst({ where: { tipo: { nombre: tipo } } });
  const cedi = await prisma.sede.findFirst({ where: { tipo: "cedi", regional: { abreviacion: regional } } });
  const r = await api.post("gestor", "/api/activos", { serial, imei, modeloId: modelo.id, destino: { sedeId: cedi.id }, ticket: "REQ-INT-1", fecha: hace(3) });
  assert.equal(r.status, 201, resp(r));
  return prisma.activo.findUnique({ where: { serial }, include: { movimientos: true } });
}
const PDF = Buffer.from("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n");
let portatil, celular, otroCelular;

caso("I11-01", {
  requisito: "RF03 / CU03", descripcion: "Vista previa de la exportación de Intune: duplicados, relleno y diferencias",
  datos: "7 filas: serial de ITOM en minúsculas y con espacios, el mismo serial repetido, «System Serial Number», un equipo que no está en ITOM, un celular con IMEI nuevo, un celular con el IMEI de otro equipo y una fila sin serial",
  esperado: "4 válidas; coinciden 3, solo en Intune 1, duplicados 1, sin serial 2, diferencias 1 (el IMEI del segundo celular repite el del primero); nada cambia en ITOM sin confirmar",
}, async () => {
  portatil = await entrada("INT-PORT-001");
  celular = await entrada("INT-CEL-001", { tipo: "CELULAR" });
  otroCelular = await entrada("INT-CEL-002", { tipo: "CELULAR", imei: "356000000000002" });
  const filas = [
    { fila: 2, serial: " int-port-001 ", usuario: "persona.a@superm.example", ultimoIngreso: "2026-12-01T08:30:00", nombre: "PC-A" },
    { fila: 3, serial: "INT-PORT-001", usuario: "persona.a@superm.example", ultimoIngreso: "2026-12-01T08:30:00" },
    { fila: 4, serial: "System Serial Number", usuario: "persona.b@superm.example" },
    { fila: 5, serial: "INT-NUEVO-9", usuario: "persona.c@superm.example", ultimoIngreso: "2026-12-02 10:00", modelo: "Equipo X" },
    { fila: 6, serial: "INT-CEL-001", imei: "356 000 000 000 001", usuario: "persona.d@superm.example", ultimoIngreso: "03/12/2026 14:15" },
    { fila: 7, serial: "INT-CEL-002", imei: "356000000000001", usuario: "persona.e@superm.example", ultimoIngreso: "2026-12-03T09:00:00" },
    { fila: 8, serial: "", usuario: "persona.f@superm.example" },
  ];
  const r = await api.post("gestor", "/api/intune", { archivo: "intune-ficticio.xlsx", filas });
  assert.equal(r.status, 200, resp(r));
  const s = r.body.resumen;
  assert.deepEqual([s.filas, s.validas, s.duplicados, s.sinSerial, s.coinciden, s.soloIntune, s.diferencias, s.actualizar], [7, 4, 1, 2, 3, 1, 1, 3]);
  assert.equal(r.body.duplicados[0].primeraFila, 2);
  assert.equal(r.body.soloIntune[0].serial, "INT-NUEVO-9");
  assert.match(r.body.diferencias[0].motivo, /IMEI 356000000000001 está repetido en el archivo \(fila 6\)/);
  const sinCambio = await prisma.activo.findUnique({ where: { id: portatil.id } });
  assert.equal(sinCambio.ultimoLoginUsuario, null);
  return `${s.filas} filas · ${s.validas} válidas · ${s.duplicados} duplicado · ${s.sinSerial} sin serial · ${s.coinciden} coinciden · ${s.soloIntune} solo en Intune · ${s.faltanEnIntune} faltan en Intune · ${s.diferencias} diferencia: ${r.body.diferencias[0].motivo} · ${s.conciliacion} % conciliado`;
});

caso("I11-02", {
  requisito: "RF03 / RF05", descripcion: "Al confirmar se actualiza el último inicio de sesión y el IMEI que falta",
  datos: "La misma exportación con confirmar; luego otra con una fecha más antigua para el portátil",
  esperado: "3 equipos actualizados; el portátil muestra persona.a y 01/12/2026 08:30 al consultarlo por el usuario; el celular queda con su IMEI; una fecha más antigua no reemplaza la última",
}, async () => {
  const filas = [
    { fila: 2, serial: "INT-PORT-001", usuario: "persona.a@superm.example", ultimoIngreso: "2026-12-01T08:30:00" },
    { fila: 3, serial: "INT-CEL-001", imei: "356000000000001", usuario: "persona.d@superm.example", ultimoIngreso: "03/12/2026 14:15" },
    { fila: 4, serial: "INT-CEL-002", usuario: "persona.e@superm.example", ultimoIngreso: "2026-12-03T09:00:00" },
  ];
  const r = await api.post("gestor", "/api/intune", { archivo: "intune-ficticio.xlsx", filas, confirmar: true });
  assert.equal(r.status, 200, resp(r));
  assert.equal(r.body.actualizados, 3);
  const b = await api.get("gestor", "/api/activos/buscar?q=persona.a");
  assert.deepEqual(b.body.map((a) => a.serial), ["INT-PORT-001"]);
  const p = await prisma.activo.findUnique({ where: { id: portatil.id } });
  const c = await prisma.activo.findUnique({ where: { id: celular.id } });
  assert.equal(p.ultimoLoginFecha.toISOString(), "2026-12-01T08:30:00.000Z");
  assert.equal(c.imei, "356000000000001");
  const viejo = await api.post("gestor", "/api/intune", { filas: [{ fila: 2, serial: "INT-PORT-001", usuario: "otra.persona@superm.example", ultimoIngreso: "2026-11-01T08:00:00" }], confirmar: true });
  assert.equal(viejo.body.actualizados, 0);
  assert.equal((await prisma.activo.findUnique({ where: { id: portatil.id } })).ultimoLoginUsuario, "persona.a@superm.example");
  return `${r.body.actualizados} actualizados · búsqueda «persona.a» → ${b.body.map((a) => a.serial).join(", ")} · último ingreso ${p.ultimoLoginUsuario} ${p.ultimoLoginFecha.toISOString().slice(0, 16)} · IMEI celular ${c.imei} · fecha antigua: ${viejo.body.actualizados} cambios`;
});

caso("I11-03", {
  requisito: "RF03 / RNF04", descripcion: "Solo el gestor importa Intune y el archivo debe tener filas",
  datos: "Analista y coordinador envían la exportación; el gestor envía un archivo sin filas",
  esperado: "Analista 403, coordinador 403; archivo vacío 400",
}, async () => {
  const filas = [{ fila: 2, serial: "INT-PORT-001" }];
  const a = await api.post("analista", "/api/intune", { filas });
  const c = await api.post("coordinador", "/api/intune", { filas });
  const v = await api.post("gestor", "/api/intune", { filas: [] });
  assert.deepEqual([a.status, c.status, v.status], [403, 403, 400]);
  return `analista ${a.status} · coordinador ${c.status} · vacío ${resp(v)}`;
});

caso("I11-04", {
  requisito: "RNF03", descripcion: "Importación de 10.000 filas en menos de 1 minuto",
  datos: "Exportación ficticia de Intune con 10.000 equipos (los 3 de ITOM y 9.997 que no están), vista previa y confirmación",
  esperado: "Las dos llamadas responden 200 y cada una tarda menos de 60 s",
}, async () => {
  const filas = Array.from({ length: 10000 }, (_, i) => ({
    fila: i + 2, serial: i < 3 ? ["INT-PORT-001", "INT-CEL-001", "INT-CEL-002"][i] : `RNF03-${String(i).padStart(6, "0")}`,
    usuario: `usuario${i}@superm.example`, ultimoIngreso: "2026-12-05T07:00:00",
  }));
  let t = performance.now();
  const vista = await api.post("gestor", "/api/intune", { filas });
  const sVista = (performance.now() - t) / 1000;
  t = performance.now();
  const conf = await api.post("gestor", "/api/intune", { filas, confirmar: true });
  const sConf = (performance.now() - t) / 1000;
  assert.deepEqual([vista.status, conf.status], [200, 200]);
  assert.ok(sVista < 60 && sConf < 60, `${sVista} s y ${sConf} s`);
  assert.equal(conf.body.resumen.soloIntune, 9997);
  return `vista previa ${sVista.toFixed(1)} s · confirmación ${sConf.toFixed(1)} s (${conf.body.actualizados} actualizados, ${conf.body.resumen.soloIntune} solo en Intune)`;
});

caso("I11-05", {
  requisito: "RF21 / CU04", descripcion: "Adjuntar y ver el acta de entrega en PDF de un movimiento",
  datos: "PDF ficticio mínimo sobre la entrada del portátil; un archivo de texto; consulta del acta por el coordinador de ATN y por el analista de BOS",
  esperado: "Adjuntar 200 y el movimiento queda con su acta; la descarga devuelve el mismo PDF; texto 400; analista de otra regional 404",
}, async () => {
  const mov = portatil.movimientos[0];
  const ruta = `/api/activos/${portatil.id}/movimientos/${mov.id}/acta`;
  const subir = async (quien, cuerpo, tipo) => request(app).put(ruta).set("Authorization", `Bearer ${await token(quien)}`).set("Content-Type", tipo).send(cuerpo);
  const ok = await subir("gestor", PDF, "application/pdf");
  const txt = await subir("gestor", Buffer.from("hola"), "application/pdf");
  assert.deepEqual([ok.status, txt.status], [200, 400], resp(ok));
  const guardado = await prisma.movimiento.findUnique({ where: { id: mov.id } });
  assert.equal(guardado.actaPdf, `movimiento-${mov.id}.pdf`);
  const ver = await request(app).get(ruta).set("Authorization", `Bearer ${await token("coordinador")}`).buffer(true).parse((res, cb) => { const d = []; res.on("data", (x) => d.push(x)); res.on("end", () => cb(null, Buffer.concat(d))); });
  assert.equal(ver.status, 200);
  assert.equal(ver.headers["content-type"], "application/pdf");
  assert.ok(Buffer.compare(ver.body, PDF) === 0);
  const ajeno = await api.get("analistaBos", ruta);
  assert.equal(ajeno.status, 404);
  return `adjuntar ${ok.status} (${guardado.actaPdf}) · texto ${resp(txt)} · coordinador ATN descarga ${ver.status} ${ver.headers["content-type"]} (${ver.body.length} bytes, igual al original) · analista BOS ${resp(ajeno)}`;
});

caso("I11-06", {
  requisito: "RF21 / RNF04", descripcion: "Quién adjunta actas y movimiento con acta al registrarlo",
  datos: "Colaboración TI intenta adjuntar; el analista de ATN registra una asignación del portátil y adjunta el acta con el id que devuelve el registro",
  esperado: "Colaboración TI 403; el registro devuelve el id del movimiento y el acta queda en ese movimiento",
}, async () => {
  const mov = portatil.movimientos[0];
  const col = await request(app).put(`/api/activos/${portatil.id}/movimientos/${mov.id}/acta`).set("Authorization", `Bearer ${await token("colaboracion")}`).set("Content-Type", "application/pdf").send(PDF);
  const tienda = await prisma.tienda.findFirst({ where: { centro: { regional: { abreviacion: "ATN" } }, estado: "AC" } });
  const m = await api.post("analista", `/api/activos/${portatil.id}/movimientos`, { tipo: "asignacion", destino: { tiendaId: tienda.id }, ticket: "REQ-INT-2", fecha: hace(1) });
  assert.equal(m.status, 201, resp(m));
  const acta = await request(app).put(`/api/activos/${portatil.id}/movimientos/${m.body.id}/acta`).set("Authorization", `Bearer ${await token("analista")}`).set("Content-Type", "application/pdf").send(PDF);
  assert.deepEqual([col.status, acta.status], [403, 200]);
  const guardado = await prisma.movimiento.findUnique({ where: { id: m.body.id } });
  assert.equal(guardado.tipo, "asignacion");
  assert.ok(guardado.actaPdf);
  return `Colaboración TI ${col.status} · asignación ${m.status} (movimiento ${m.body.id}) · acta del analista ${acta.status}`;
});

caso("I11-07", {
  requisito: "RNF02 / RF05", descripcion: "Consulta por serial en menos de 2 segundos con 20.000 activos",
  datos: "20.000 activos ficticios adicionales; 5 búsquedas por serial de equipos al azar y una por parte del serial",
  esperado: "Cada búsqueda responde 200 con el equipo y tarda menos de 2 s",
}, async () => {
  const modelo = await prisma.modeloEquipo.findFirst({ where: { tipo: { nombre: "COMPUTADOR PORTATIL" } } });
  const regional = await prisma.regional.findUnique({ where: { abreviacion: "ATN" } });
  const ya = await prisma.activo.count();
  const faltan = Math.max(0, 20000 - ya);
  for (let i = 0; i < faltan; i += 5000) {
    await prisma.activo.createMany({ data: Array.from({ length: Math.min(5000, faltan - i) }, (_, k) => ({ serial: `RNF02-${String(i + k).padStart(6, "0")}`, modeloId: modelo.id, regionalId: regional.id, estado: "bodega" })) });
  }
  const total = await prisma.activo.count();
  const buscados = [17, 4321, 9999, 15000, faltan - 1].map((n) => `RNF02-${String(n).padStart(6, "0")}`).concat("RNF02-0123");
  const tiempos = [];
  for (const q of buscados) {
    const t = performance.now();
    const r = await api.get("gestor", `/api/activos/buscar?q=${q}`);
    tiempos.push(performance.now() - t);
    assert.equal(r.status, 200);
    assert.ok(r.body.some((a) => a.serial.startsWith(q)), q);
  }
  assert.ok(Math.max(...tiempos) < 2000, `${Math.max(...tiempos)} ms`);
  return `${total.toLocaleString("es-CO")} activos · ${buscados.length} búsquedas entre ${Math.round(Math.min(...tiempos))} y ${Math.round(Math.max(...tiempos))} ms`;
});
