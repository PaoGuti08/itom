// Historial ficticio de solicitudes de celulares: todas las semanas de revisiones desde agosto de 2026 (lunes, o martes si el lunes
// es festivo), con sus lotes, despachos, denegadas, y las de esta semana enviadas o en borrador.
// Uso (en backend): node prisma/celulares-historial.js   (lo ejecuta npm run datos-ficticios)
// Todos los datos son inventados; los tickets empiezan por FIC-. Si se ejecuta otra vez, primero borra los anteriores.
import "dotenv/config";
import { prisma } from "../src/lib/prisma.js";
import { soportesDe, verificacionesDe, DIAGNOSTICOS, nombreLote, MOTIVOS_DENEGACION } from "../src/lib/celulares.js";
import { revisionDe, diaRevision } from "../src/lib/festivos.js";

const DESDE = new Date("2026-08-03T00:00:00Z"); // primer lunes del desarrollo de ITOM
const POR_SEMANA = 10;
const DIA = 86400000;
const DOMINIO = "superm.example";
const NOMBRES = ["valentina", "santiago", "mariana", "sebastian", "camila", "andres", "daniela", "felipe", "laura", "mateo", "paula", "julian", "sara", "nicolas", "manuela", "tomas", "isabella", "samuel", "luciana", "emilio"];
const APELLIDOS = ["rios", "gomez", "mejia", "castano", "osorio", "henao", "lopez", "zapata", "arango", "vargas", "restrepo", "cardona", "munoz", "salazar", "ortiz", "duque"];
const MODELOS = ["Samsung Galaxy A15", "Samsung Galaxy A25", "Samsung Galaxy A35", "Motorola Moto G24", "Xiaomi Redmi 13C", "Samsung Galaxy S23 FE"];
const TIPOS = ["ingreso", "ingreso", "ingreso", "reemplazo", "reemplazo", "renovacion", "encargo_ascenso", "hurto_perdida", "cambio_jd"];

// Aleatorio con semilla: los mismos datos cada vez
let semilla = 20261130;
const azar = () => ((semilla = (semilla * 1103515245 + 12345) % 2147483648) / 2147483648);
const uno = (l) => l[Math.floor(azar() * l.length)];
const digitos = (n) => Array.from({ length: n }, (_, i) => (i === 0 ? 1 + Math.floor(azar() * 9) : Math.floor(azar() * 10))).join("");
const letras = (n) => Array.from({ length: n }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ"[Math.floor(azar() * 24)]).join("");
const correo = () => `${uno(NOMBRES)}.${uno(APELLIDOS)}${10 + Math.floor(azar() * 90)}@${DOMINIO}`;
const DIAGS = DIAGNOSTICOS.filter((g) => g.grupo !== "Sin falla" && g.grupo !== "Hurto o pérdida").flatMap((g) => g.opciones);
const HURTO = DIAGNOSTICOS.find((g) => g.grupo === "Hurto o pérdida").opciones;
const colombia = (dia, hora) => new Date(dia.getTime() + (hora + 5) * 3600000); // día (0:00 UTC) a esa hora de Colombia

const MARCA = "Dato de prueba (celulares)";

async function borrar() {
  const viejas = await prisma.solicitudCelular.findMany({ where: { ticket: { startsWith: "FIC-" } }, select: { id: true, loteId: true, despachoItemId: true } });
  await prisma.solicitudCelular.deleteMany({ where: { id: { in: viejas.map((v) => v.id) } } });
  // Sus despachos (guía GCEL…): los ítems, los celulares que ya se recibieron (activos) y los despachos
  const items = await prisma.despachoItem.findMany({ where: { despacho: { guia: { startsWith: "GCEL" } } }, select: { id: true, activoId: true, despachoId: true } });
  await prisma.despachoItem.deleteMany({ where: { id: { in: items.map((x) => x.id) } } });
  const activos = items.map((x) => x.activoId).filter(Boolean);
  await prisma.movimiento.deleteMany({ where: { activoId: { in: activos } } });
  await prisma.activo.deleteMany({ where: { id: { in: activos } } });
  await prisma.despacho.deleteMany({ where: { guia: { startsWith: "GCEL" } } });
  for (const id of new Set(viejas.map((v) => v.loteId).filter(Boolean))) {
    if (!(await prisma.solicitudCelular.count({ where: { loteId: id } }))) await prisma.loteCelulares.delete({ where: { id } });
  }
  return viejas.length;
}

async function main() {
  const borradas = await borrar();
  const admin = await prisma.usuario.findFirst({ where: { esAdmin: true }, orderBy: { id: "asc" } });
  const gestora = (await prisma.usuario.findFirst({ where: { rol: "gestor", activo: true }, orderBy: { id: "asc" } })) ?? admin;
  const regionales = await prisma.regional.findMany({ orderBy: { id: "asc" } });
  const cargos = await prisma.cargoEmpresa.findMany({ select: { id: true, nombre: true }, orderBy: { id: "asc" } });
  // Quién diligencia en cada regional: un analista o coordinador de esa regional, si existe
  const asignaciones = await prisma.usuarioRegional.findMany({ where: { usuario: { rol: { in: ["analista", "coordinador"] }, activo: true } }, select: { usuarioId: true, regionalId: true } });
  const quien = (regionalId) => uno(asignaciones.filter((a) => a.regionalId === regionalId).map((a) => a.usuarioId).concat(asignaciones.some((a) => a.regionalId === regionalId) ? [] : [admin.id]));

  // Lunes de esta semana (Colombia) y las revisiones anteriores
  const hoyCol = new Date(`${new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" })}T00:00:00Z`);
  const lunesHoy = new Date(hoyCol.getTime() - ((hoyCol.getUTCDay() + 6) % 7) * DIA);
  const SEMANAS = Math.max(1, Math.round((lunesHoy - DESDE) / (7 * DIA)));
  let creadas = 0, n = 0;
  const cuenta = {};

  for (let k = SEMANAS; k >= 0; k--) {
    // Semana de envío: la que termina el domingo antes de la revisión k (k = 0 es la semana en curso)
    const inicioEnvio = new Date(lunesHoy.getTime() - k * 7 * DIA);
    const revision = k === 0 ? null : diaRevision(new Date(inicioEnvio.getTime() + 7 * DIA));
    let lote = null;
    if (revision && revision <= hoyCol) {
      const nombre = nombreLote(revision);
      lote = (await prisma.loteCelulares.findUnique({ where: { nombre } }))
        ?? (await prisma.loteCelulares.create({ data: { nombre, fecha: revision, creadoPorId: gestora.id, creadoEn: colombia(revision, 15) } }));
    }
    const total = k === 0 ? POR_SEMANA + 4 : POR_SEMANA + Math.floor(azar() * 5) - 2;
    for (let i = 0; i < total; i++) {
      n++;
      const r = regionales[n % regionales.length];
      const tipo = uno(TIPOS);
      const garantiaVigente = tipo === "renovacion" ? azar() < 0.3 : null;
      const cargo = cargos.length ? uno(cargos) : null;
      const diasDesdeLunes = Math.floor(azar() * (k === 0 ? Math.max(1, (hoyCol - inicioEnvio) / DIA + 1) : 7));
      const fechaEnvio = colombia(new Date(inicioEnvio.getTime() + diasDesdeLunes * DIA), 8 + Math.floor(azar() * 9));
      const activaSim = azar() < 0.35;
      const conAnterior = ["reemplazo", "renovacion", "hurto_perdida"].includes(tipo);

      // Estado según la semana
      const p = azar();
      let estado;
      if (k === 0) estado = i < 4 ? "borrador" : "enviada";
      else if (k === 1) estado = p < 0.15 ? "denegada" : p < 0.8 ? "en_lote" : "despachada";
      // Las denegadas de semanas anteriores ya se corrigieron y salieron en otra revisión
      else if (k === 2) estado = p < 0.35 ? "en_lote" : "despachada";
      else estado = "despachada";
      cuenta[estado] = (cuenta[estado] ?? 0) + 1;

      const revisada = !["borrador", "enviada"].includes(estado);
      const enLote = ["en_lote", "despachada"].includes(estado);
      const despachadaEn = estado === "despachada" ? colombia(new Date(revision.getTime() + (2 + Math.floor(azar() * 4)) * DIA), 11) : null;
      const verificacion = Object.fromEntries(verificacionesDe(tipo).map((v) => [v.clave, true]));
      await prisma.solicitudCelular.create({
        data: {
          estado, regionalId: r.id, usuarioCorreo: correo(), cargo: cargo?.nombre ?? "Asistente de ventas", cargoId: cargo?.id ?? null,
          ticket: `FIC-${digitos(6)}`, tipo, deuda: tipo === "ingreso" && azar() < 0.25,
          activaSim, tipoActivacion: activaSim ? uno(["nueva", "reposicion"]) : null,
          cedula: activaSim ? digitos(10) : null, iccid: activaSim ? `8957${digitos(15)}` : null,
          garantiaVigente,
          modeloAnterior: conAnterior ? uno(MODELOS) : null, serialAnterior: conAnterior ? `${letras(3)}${digitos(7)}` : null,
          imeiAnterior: conAnterior ? `35${digitos(13)}` : null, responsableAnterior: conAnterior ? correo() : null,
          diagnostico: conAnterior ? (tipo === "hurto_perdida" ? uno(HURTO) : uno(DIAGS)) : null,
          observaciones: "Dato de prueba",
          soportes: soportesDe(tipo, garantiaVigente).filter((x) => !x.opcional).map((x) => x.clave),
          verificacion: revisada && estado !== "denegada" ? verificacion : {},
          motivoDenegacion: estado === "denegada" ? uno(MOTIVOS_DENEGACION.filter((m) => m !== "Otro")) : null,
          fechaEnvio: estado === "borrador" ? null : fechaEnvio,
          revisadaPorId: revisada ? gestora.id : null, revisadaEn: revisada ? colombia(revisionDe(fechaEnvio), 9 + Math.floor(azar() * 3)) : null,
          loteId: enLote ? lote?.id ?? null : null,
          verificacionTi: estado === "despachada" ? verificacion : {},
          // Serial e IMEI únicos (el celular nuevo se vuelve activo al recibirlo)
          modeloNuevo: estado === "despachada" ? uno(MODELOS) : null, serialNuevo: estado === "despachada" ? `CEL${String(n).padStart(7, "0")}` : null,
          imeiNuevo: estado === "despachada" ? `3599${String(n).padStart(11, "0")}` : null,
          finGarantiaNuevo: estado === "despachada" ? new Date(despachadaEn.getTime() + 365 * DIA) : null,
          guiaDespacho: estado === "despachada" ? `GU${digitos(8)}` : null, despachadaEn,
          creadoPorId: quien(r.id), creadaEn: new Date(fechaEnvio.getTime() - 3600000),
        },
      });
      creadas++;
    }
  }
  // Despachos: Colaboración TI despacha cada regional de un lote con una guía. Los de hace más de 4 días
  // ya llegaron (la regional confirmó la recepción y el celular es un activo en el CEDI); los recientes van en camino.
  const despachadas = await prisma.solicitudCelular.findMany({ where: { ticket: { startsWith: "FIC-" }, estado: "despachada" }, orderBy: { id: "asc" } });
  const tipoCel = (await prisma.tipoEquipo.findMany()).find((t) => /CELULAR/i.test(t.nombre)) ?? (await prisma.tipoEquipo.create({ data: { nombre: "CELULAR" } }));
  const modelos = new Map();
  const modeloDe = async (nombre) => {
    if (!modelos.has(nombre)) {
      const m = (await prisma.modeloEquipo.findFirst({ where: { tipoId: tipoCel.id, modelo: nombre } })) ?? (await prisma.modeloEquipo.create({ data: { tipoId: tipoCel.id, modelo: nombre } }));
      modelos.set(nombre, m.id);
    }
    return modelos.get(nombre);
  };
  const grupos = new Map();
  for (const s of despachadas) {
    const k = `${s.loteId}-${s.regionalId}`;
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(s);
  }
  let despachos = 0, enCamino = 0;
  for (const lista of grupos.values()) {
    const { regionalId, despachadaEn } = lista[0];
    const sede = await prisma.sede.findFirst({ where: { regionalId, tipo: "cedi" } }) ?? (await prisma.sede.findFirst({ where: { regionalId } }));
    if (!sede) continue;
    const guia = `GCEL${digitos(6)}`;
    const fechaDespacho = new Date(`${new Date(despachadaEn.getTime() - 5 * 3600000).toISOString().slice(0, 10)}T00:00:00Z`);
    const llego = hoyCol.getTime() - fechaDespacho.getTime() > 4 * DIA;
    const recibido = new Date(fechaDespacho.getTime() + (1 + Math.floor(azar() * 3)) * DIA);
    const despacho = await prisma.despacho.create({ data: { guia, fechaDespacho, origen: "colaboracion_ti", regionalId, sedeId: sede.id, creadoPorId: admin.id, creadoEn: despachadaEn } });
    despachos++;
    for (const s of lista) {
      const modeloId = await modeloDe(s.modeloNuevo);
      let activoId = null;
      if (llego) {
        const a = await prisma.activo.create({
          data: {
            serial: s.serialNuevo, imei: s.imeiNuevo, finGarantia: s.finGarantiaNuevo, modeloId, origen: "colaboracion_ti",
            estado: "bodega", tipoUbicacion: "sede", sedeId: sede.id, regionalId, fechaCompra: fechaDespacho, observaciones: MARCA,
            movimientos: { create: { tipo: "entrada", fecha: recibido, sedeDestinoId: sede.id, regionalDestinoId: regionalId, usuarioId: admin.id, observaciones: `Recibido del despacho con guía ${guia} · celular de ${s.usuarioCorreo}` } },
          },
        });
        activoId = a.id;
      } else enCamino++;
      const item = await prisma.despachoItem.create({
        data: {
          despachoId: despacho.id, modeloId, serial: s.serialNuevo, imei: s.imeiNuevo, finGarantia: s.finGarantiaNuevo,
          ...(llego ? { estado: "recibido", sinDanos: true, funciona: true, accesoriosCompletos: true, recibidoPorId: s.creadoPorId, fechaRecepcion: recibido, activoId } : {}),
        },
      });
      await prisma.solicitudCelular.update({ where: { id: s.id }, data: { guiaDespacho: guia, despachadaEn, despachoItemId: item.id } });
    }
  }
  console.log(`Despachos de celulares: ${despachos} (${enCamino} celulares en camino; los demás ya recibidos como activos).`);

  // "Actualizada": la fecha del último paso, no la de hoy
  await prisma.$executeRaw`UPDATE solicitud_celular SET actualizada_en = COALESCE(despachada_en, revisada_en, fecha_envio, creada_en) WHERE ticket LIKE 'FIC-%'`;
  console.log(`Celulares: ${borradas} anteriores borradas; ${creadas} creadas en ${SEMANAS} semanas (${Object.entries(cuenta).map(([e, c]) => `${c} ${e}`).join(", ")}).`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
