// Crea solicitudes de celulares ficticias para probar la revisión, el lote y el despacho.
// Uso (en backend):  node prisma/celulares-prueba.js
//
// - Usa el equipo de prueba del paso 37 (ejecuta antes npm run usuarios-prueba)
//   y los cargos y modelos del paso 53 (ejecuta antes node prisma/cargos-y-gamas.js).
// - 7 solicitudes llegan "enviadas el viernes pasado", antes del cierre: entran al lote de hoy.
// - 1 llega hoy, después del cierre: sale en "Próximo lunes".
// - Todos los datos son inventados y aleatorios; los tickets empiezan por PRB-.
// - Si lo ejecutas otra vez, primero borra las solicitudes PRB- anteriores (y sus lotes y despachos sin recibir).
// - Una trae un cargo nuevo, que no está en la lista: para aprobarla, primero creas el cargo.
// - Al final muestra los datos ficticios de cada celular nuevo para que Colaboración TI los aliste.
import "dotenv/config";
import { prisma } from "../src/lib/prisma.js";
import { soportesDe, faltantes, inicioSemana, gamaSugerida } from "../src/lib/celulares.js";

const DOMINIO = "superm.example";
const NOMBRES = ["valentina", "santiago", "mariana", "sebastian", "camila", "andres", "daniela", "felipe", "laura", "mateo", "paula", "julian", "sara", "nicolas", "manuela", "tomas"];
const APELLIDOS = ["rios", "gomez", "mejia", "castano", "osorio", "henao", "lopez", "zapata", "arango", "vargas", "restrepo", "cardona", "munoz", "salazar"];

const azar = (lista) => lista[Math.floor(Math.random() * lista.length)];
const digitos = (n) => Array.from({ length: n }, (_, i) => (i === 0 ? 1 + Math.floor(Math.random() * 9) : Math.floor(Math.random() * 10))).join("");
const letras = (n) => Array.from({ length: n }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ"[Math.floor(Math.random() * 24)]).join("");
const correo = () => `${azar(NOMBRES)}.${azar(APELLIDOS)}${Math.floor(Math.random() * 90) + 10}@${DOMINIO}`;
const ticket = () => `PRB-${digitos(6)}`;
const serial = () => `${letras(3)}${digitos(7)}`;
const iccid = () => `8957${digitos(15)}`;
const fechaIso = (d) => d.toISOString().slice(0, 10);

// Quién pide cada una (equipo de prueba del paso 37) y en qué regional
const SOLICITUDES = [
  { quien: "coordinador2", regional: "VAL", tipo: "ingreso", cargo: "Analista de seguridad", sim: "nueva" },
  { quien: "analista1.val", regional: "VAL", tipo: "reemplazo", cargo: "Jefe de tienda", conserva: true, diagnostico: "Operativo o funcional" },
  { quien: "coordinador2", regional: "VAL", tipo: "hurto_perdida", cargo: "Supervisor de seguridad", diagnostico: "Reporte de hurto" },
  { quien: "analista1.eje", regional: "EJE", tipo: "renovacion", cargo: "Asistente de ventas", garantia: false, sim: "reposicion", diagnostico: "No carga" },
  { quien: "analista1.eje", regional: "EJE", tipo: "ingreso", cargo: "Jefe de despachos", area: "Despachos" },
  { quien: "coordinador1", regional: "ATN", tipo: "encargo_ascenso", cargo: "Gerente regional" },
  // Cargo nuevo: el regional no lo encontró en la lista y lo escribió
  { quien: "analista1.atn", regional: "ATN", tipo: "cambio_jd", cargo: "Analista de prevención de pérdidas", nuevo: true },
  // Esta llega hoy, después del cierre: va para el lote del próximo lunes
  { quien: "analista1.atn", regional: "ATN", tipo: "ingreso", cargo: "Auxiliar de bodega", hoy: true },
];

// Además, solicitudes de más regionales (abundantes, para la revisión): copian los casos de arriba
// con el analista 1 de cada regional del equipo de prueba.
const MAS_REGIONALES = ["ATO", "ATS", "BOS", "BON", "CNB", "SAN", "CAT", "VDU", "CER", "URA", "IBA", "SIB"];
const BASE = SOLICITUDES.filter((s) => !s.nuevo && !s.hoy);
const EXTRA = MAS_REGIONALES.flatMap((r, i) => [0, 1].map((k) => ({ ...BASE[(i * 2 + k) % BASE.length], quien: `analista1.${r.toLowerCase()}`, regional: r, extra: true })));

async function borrarAnteriores() {
  const viejas = await prisma.solicitudCelular.findMany({
    where: { ticket: { startsWith: "PRB-" } },
    select: { id: true, loteId: true, despachoItemId: true },
  });
  if (!viejas.length) return 0;
  const items = viejas.map((v) => v.despachoItemId).filter(Boolean);
  const lotes = [...new Set(viejas.map((v) => v.loteId).filter(Boolean))];
  await prisma.$transaction(async (tx) => {
    await tx.solicitudCelular.deleteMany({ where: { id: { in: viejas.map((v) => v.id) } } });
    // Los celulares que aún no se recibieron salen de Despachos; los recibidos ya son activos y se quedan
    const pendientes = await tx.despachoItem.findMany({ where: { id: { in: items }, estado: "pendiente" }, select: { despachoId: true } });
    await tx.despachoItem.deleteMany({ where: { id: { in: items }, estado: "pendiente" } });
    for (const despachoId of new Set(pendientes.map((p) => p.despachoId))) {
      if (!(await tx.despachoItem.count({ where: { despachoId } }))) await tx.despacho.delete({ where: { id: despachoId } });
    }
    for (const id of lotes) {
      if (!(await tx.solicitudCelular.count({ where: { loteId: id } }))) await tx.loteCelulares.delete({ where: { id } });
    }
  });
  return viejas.length;
}

async function main() {
  // Las de más regionales solo si existen esas regionales y su analista
  const existentes = new Set((await prisma.usuario.findMany({ where: { correo: { in: EXTRA.map((s) => `${s.quien}@${DOMINIO}`) } }, select: { correo: true } })).map((u) => u.correo.split("@")[0]));
  const conRegional = new Set((await prisma.regional.findMany({ where: { abreviacion: { in: MAS_REGIONALES } }, select: { abreviacion: true } })).map((r) => r.abreviacion));
  SOLICITUDES.push(...EXTRA.filter((s) => existentes.has(s.quien) && conRegional.has(s.regional)));
  const usuarios = await prisma.usuario.findMany({
    where: { correo: { in: [...new Set(SOLICITUDES.map((s) => `${s.quien}@${DOMINIO}`))] } },
    select: { id: true, correo: true },
  });
  const idUsuario = new Map(usuarios.map((u) => [u.correo.split("@")[0], u.id]));
  const faltaUsuario = SOLICITUDES.find((s) => !idUsuario.has(s.quien));
  if (faltaUsuario) {
    console.error(`No existe ${faltaUsuario.quien}@${DOMINIO}. Ejecuta primero: npm run usuarios-prueba -- "TuContraseñaDePrueba"`);
    process.exit(1);
  }
  const regionales = await prisma.regional.findMany({
    where: { abreviacion: { in: [...new Set(SOLICITUDES.map((s) => s.regional))] } },
    select: { id: true, abreviacion: true, sedes: { where: { tipo: "cedi" }, select: { id: true } } },
  });
  const regional = new Map(regionales.map((r) => [r.abreviacion, r]));
  if (["VAL", "EJE", "ATN"].some((r) => !regional.has(r))) {
    console.error("Faltan regionales (VAL, EJE o ATN) en ITOM. No se cambió nada.");
    process.exit(1);
  }

  const cargos = await prisma.cargoEmpresa.findMany({ select: { id: true, nombre: true, gama: true } });
  const cargo = new Map(cargos.map((c) => [c.nombre, c]));
  const faltaCargo = SOLICITUDES.find((s) => !s.nuevo && !cargo.has(s.cargo));
  if (faltaCargo) {
    console.error(`No está el cargo "${faltaCargo.cargo}". Ejecuta primero: node prisma/cargos-y-gamas.js`);
    process.exit(1);
  }
  const modelos = await prisma.modeloEquipo.findMany({ where: { gama: { not: null } }, select: { modelo: true, gama: true } });

  const borradas = await borrarAnteriores();
  if (borradas) console.log(`Borré ${borradas} solicitudes de prueba anteriores (PRB-).`);

  // Viernes pasado, 3:00 p. m. (Colombia): antes del cierre del domingo
  const viernes = new Date(inicioSemana().getTime() - (2 * 24 + 9) * 3600 * 1000);
  const creadas = [];
  for (const p of SOLICITUDES) {
    const conAnterior = ["reemplazo", "renovacion", "hurto_perdida"].includes(p.tipo);
    const usuario = correo();
    const datos = {
      estado: "enviada",
      fechaEnvio: p.hoy ? new Date() : viernes,
      regionalId: regional.get(p.regional).id,
      usuarioCorreo: usuario,
      esCelularArea: Boolean(p.area),
      areaNombre: p.area ?? null,
      cargo: p.cargo,
      cargoId: p.nuevo ? null : cargo.get(p.cargo).id,
      cargoNuevo: Boolean(p.nuevo),
      ticket: ticket(),
      tipo: p.tipo,
      activaSim: Boolean(p.sim),
      tipoActivacion: p.sim ?? null,
      cedula: p.sim ? digitos(10) : null,
      iccid: p.sim ? iccid() : null,
      garantiaVigente: p.tipo === "renovacion" ? Boolean(p.garantia) : null,
      anteriorConservaEquipo: Boolean(p.conserva),
      modeloAnterior: conAnterior ? azar(["GALAXY A15", "GALAXY A25", "MOTO G24"]) : null,
      serialAnterior: conAnterior ? serial() : null,
      imeiAnterior: conAnterior ? `35${digitos(13)}` : null,
      responsableAnterior: conAnterior ? (p.tipo === "reemplazo" ? correo() : usuario) : null,
      diagnostico: conAnterior ? p.diagnostico : null,
      soportes: soportesDe(p.tipo, p.tipo === "renovacion" ? Boolean(p.garantia) : null).map((x) => x.clave),
      creadoPorId: idUsuario.get(p.quien),
    };
    const f = faltantes(datos);
    if (f.length) throw new Error(`La solicitud de prueba ${p.tipo} quedó incompleta: ${f.join(", ")}`);
    creadas.push({ ...(await prisma.solicitudCelular.create({ data: datos })), p });
  }

  console.log(`\nListo: ${creadas.length} solicitudes de prueba enviadas.`);
  console.log(`  ${creadas.length - 1} del viernes pasado (entran al lote de hoy) y 1 de hoy (sale en Próximo lunes).\n`);
  console.log("Para probar:");
  console.log("  1. Con tu usuario: Administración → Cargos y gamas → crea \"Analista de prevención de pérdidas\" (está en Por crear).");
  console.log("     Luego Revisión de celulares → marca los checks, aprueba y arma el lote.");
  console.log("  2. Con colaboracion1@superm.example: Lotes de celulares → abre el lote y usa estos datos:\n");

  // Datos ficticios del celular nuevo de cada una, y una guía por regional
  const hoy = new Date();
  const garantia = fechaIso(new Date(hoy.getFullYear() + 1, hoy.getMonth(), hoy.getDate()));
  // El modelo es el de la gama del cargo (la del cargo nuevo es la que sugiere ITOM; puedes cambiarla al crearlo)
  const filas = creadas.filter((c) => !c.p.hoy).map((c) => {
    const gama = cargo.get(c.cargo)?.gama ?? gamaSugerida(c.cargo);
    return {
      Regional: c.p.regional, Ticket: c.ticket, Cargo: c.cargo,
      Modelo: modelos.find((m) => m.gama === gama)?.modelo ?? "(sin modelo de esa gama)",
      Serial: serial(), IMEI: `35${digitos(13)}`, "Fin de garantía": garantia,
    };
  });
  console.table(filas);
  const guias = Object.fromEntries([...new Set(filas.map((f) => f.Regional))].map((r) => [r, `GU-${digitos(7)}`]));
  console.log("Guías:", Object.entries(guias).map(([r, g]) => `${r} ${g}`).join(" · "));
  const sinCedi = regionales.filter((r) => !r.sedes.length).map((r) => r.abreviacion);
  if (sinCedi.length) console.log(`\nOjo: ${sinCedi.join(", ")} no tiene CEDI registrado; no se podrá despachar ahí hasta crearlo.`);
  console.log("\n  3. Rechaza una (por ejemplo la de cambio JD) para ver el aviso al regional y a ti.");
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());