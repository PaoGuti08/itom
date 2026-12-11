import { prisma } from "./prisma.js";
import { clave, coordinadoresPorRegional } from "./informe.js";
import { enviarCorreo } from "./correo.js";

const DIA = 86400000;
const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const MESES_CORTOS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

// Lo que se escribe cuando la novedad no tiene el dato
export const SIN_DATO = { observaciones: "sin observación", ticket: "ticket no reportado", responsable: "sin responsable" };

const inicioDelDia = (f) => { const d = new Date(f); d.setHours(0, 0, 0, 0); return d; };
const porcentaje = (inoperativos, puestos) => (puestos ? Math.round((inoperativos / puestos) * 10000) / 100 : null);

// POS en falla de un corte (nuevos y persistentes), con lo necesario para el correo
async function posEnFalla(corteId) {
  const detalles = await prisma.detalleCorte.findMany({
    where: { corteId, clasificacion: { not: "recuperado" } },
    select: {
      novedad: {
        select: {
          id: true, pos: true, estadoMonitoreo: true, formato: true, host: true, numero: true,
          causa: true, observaciones: true, ticket: true, responsable: true,
          primerCorte: { select: { fechaHora: true } },
          tienda: {
            select: {
              codigoTienda: true, nombre: true,
              centro: { select: { codigo: true, regionalId: true, regional: { select: { codigo: true, nombre: true, abreviacion: true } } } },
            },
          },
        },
      },
    },
  });
  return detalles.map((d) => d.novedad);
}

// Primer corte de cada día (mañana) o último de los días con más de un corte (tarde),
// desde el inicio hasta la fecha indicada (incluida)
async function cortesDelDia(hasta, cual) {
  const cortes = await prisma.cortePos.findMany({
    where: { fechaHora: { lte: hasta } },
    orderBy: { fechaHora: "asc" },
    select: { id: true, fechaHora: true },
  });
  const porDia = new Map();
  for (const c of cortes) porDia.set(clave(c.fechaHora), [...(porDia.get(clave(c.fechaHora)) ?? []), c]);
  return [...porDia.values()]
    .filter((lista) => cual === "manana" || lista.length > 1)
    .map((lista) => (cual === "manana" ? lista[0] : lista.at(-1)));
}

// Gráfica "POS defectuosas cada mañana" (o cada tarde): promedio de cada mes anterior (hasta 12)
// y cada día del mes del corte
async function serieMananas(corte, cual = "manana") {
  const mananas = await cortesDelDia(corte.fechaHora, cual);
  const conteos = await prisma.detalleCorte.groupBy({
    by: ["corteId"],
    where: { corteId: { in: mananas.map((c) => c.id) }, clasificacion: { not: "recuperado" } },
    _count: { _all: true },
  });
  const enFalla = new Map(conteos.map((c) => [c.corteId, c._count._all]));
  const mesDelCorte = corte.fechaHora.getFullYear() * 12 + corte.fechaHora.getMonth();

  const meses = new Map();
  const dias = [];
  for (const c of mananas) {
    const f = c.fechaHora;
    const valor = enFalla.get(c.id) ?? 0;
    const mes = f.getFullYear() * 12 + f.getMonth();
    if (mes === mesDelCorte) {
      dias.push({ etiqueta: `${String(f.getDate()).padStart(2, "0")}-${MESES_CORTOS[f.getMonth()]}`, valor });
    } else if (mesDelCorte - mes <= 12) {
      const m = meses.get(mes) ?? { etiqueta: MESES[f.getMonth()], suma: 0, cortes: 0 };
      m.suma += valor;
      m.cortes++;
      meses.set(mes, m);
    }
  }
  const barras = [
    ...[...meses.values()].map((m) => ({ etiqueta: m.etiqueta, valor: Math.round(m.suma / m.cortes) })),
    ...dias,
  ];
  const promedio = barras.length ? Math.round((barras.reduce((s, b) => s + b.valor, 0) / barras.length) * 100) / 100 : 0;
  return { barras, promedio };
}

// Datos del correo de un corte. Si es el primer corte del día es el correo de la mañana;
// si no, es el de la tarde y se compara con el de la mañana.
export async function datosCorreo(corteId) {
  const corte = await prisma.cortePos.findUnique({ where: { id: corteId }, select: { id: true, fechaHora: true } });
  if (!corte) return null;

  const inicio = inicioDelDia(corte.fechaHora);
  const primeroDelDia = await prisma.cortePos.findFirst({
    where: { fechaHora: { gte: inicio, lt: new Date(inicio.getTime() + DIA) } },
    orderBy: { fechaHora: "asc" },
    select: { id: true, fechaHora: true },
  });
  const esManana = primeroDelDia.id === corte.id;

  // Regionales, puestos POS de las tiendas que cuentan (AC y CT) y coordinadores
  const regionales = await prisma.regional.findMany({ select: { id: true, abreviacion: true, nombre: true } });
  const tiendas = await prisma.tienda.findMany({
    where: { estado: { in: ["AC", "CT"] } },
    select: { puestosPos: true, centro: { select: { regionalId: true } } },
  });
  const coordinadorDe = await coordinadoresPorRegional(regionales.map((r) => r.id));
  const puestosPorRegional = new Map();
  for (const t of tiendas) {
    puestosPorRegional.set(t.centro.regionalId, (puestosPorRegional.get(t.centro.regionalId) ?? 0) + (t.puestosPos ?? 0));
  }
  const tiendasSinPuestos = tiendas.filter((t) => t.puestosPos === null).length;

  const enFalla = await posEnFalla(corte.id);
  const enFallaManana = esManana ? enFalla : await posEnFalla(primeroDelDia.id);
  const contarPorRegional = (lista) => {
    const m = new Map();
    for (const n of lista) m.set(n.tienda.centro.regionalId, (m.get(n.tienda.centro.regionalId) ?? 0) + 1);
    return m;
  };
  const inoperativos = contarPorRegional(enFalla);
  const inoperativosManana = contarPorRegional(enFallaManana);
  // Tarde frente a mañana: cuáles se solucionaron, cuáles siguen y cuáles son nuevas
  const idsManana = new Set(enFallaManana.map((n) => n.id));
  const idsTarde = new Set(enFalla.map((n) => n.id));
  const solucionadas = contarPorRegional(enFallaManana.filter((n) => !idsTarde.has(n.id)));
  const yaEnManana = contarPorRegional(enFalla.filter((n) => idsManana.has(n.id)));
  const nuevas = contarPorRegional(enFalla.filter((n) => !idsManana.has(n.id)));

  // Indicador por regional
  const porRegional = regionales
    .map((r) => {
      const puestos = puestosPorRegional.get(r.id) ?? 0;
      const inop = inoperativos.get(r.id) ?? 0;
      return {
        regional: r.nombre ?? r.abreviacion, coordinador: coordinadorDe(r.id), puestos, inoperativos: inop, porcentaje: porcentaje(inop, puestos),
        manana: inoperativosManana.get(r.id) ?? 0, solucionadas: solucionadas.get(r.id) ?? 0, yaEnManana: yaEnManana.get(r.id) ?? 0, nuevas: nuevas.get(r.id) ?? 0,
      };
    }); // todas las regionales, también las que están en 0: así saben que todo está bien

  // Indicador por coordinador: suma de sus regionales
  const grupos = new Map();
  for (const r of porRegional) {
    const g = grupos.get(r.coordinador) ?? { coordinador: r.coordinador, puestos: 0, inoperativos: 0, manana: 0, solucionadas: 0, yaEnManana: 0, nuevas: 0 };
    for (const k of ["puestos", "inoperativos", "manana", "solucionadas", "yaEnManana", "nuevas"]) g[k] += r[k];
    grupos.set(r.coordinador, g);
  }
  const ordenar = (a, b) => (b.porcentaje ?? -1) - (a.porcentaje ?? -1) || b.inoperativos - a.inoperativos;
  const porCoordinador = [...grupos.values()]
    .map((g) => ({ ...g, porcentaje: porcentaje(g.inoperativos, g.puestos), diferencia: g.manana - g.inoperativos, tasaSolucion: g.manana ? Math.round((g.solucionadas / g.manana) * 1000) / 10 : null }))
    .sort(ordenar);
  porRegional.sort(ordenar);

  const puestosTotal = porRegional.reduce((s, r) => s + r.puestos, 0);
  const sol = enFallaManana.filter((n) => !idsTarde.has(n.id)).length;
  const total = {
    puestos: puestosTotal, inoperativos: enFalla.length, porcentaje: porcentaje(enFalla.length, puestosTotal), manana: enFallaManana.length,
    diferencia: enFallaManana.length - enFalla.length, solucionadas: sol, yaEnManana: enFalla.filter((n) => idsManana.has(n.id)).length,
    nuevas: enFalla.filter((n) => !idsManana.has(n.id)).length, tasaSolucion: enFallaManana.length ? Math.round((sol / enFallaManana.length) * 1000) / 10 : null,
  };

  // Detalle: los días de indisponibilidad se cuentan por fecha, del día en que apareció al día del corte
  const diaCorte = inicioDelDia(corte.fechaHora);
  const detalle = enFalla
    .map((n) => {
      const c = n.tienda.centro;
      const observaciones = [n.causa, n.observaciones].filter(Boolean).join(" | ");
      return {
        formato: n.formato ?? `${c.codigo}-${c.regional.codigo}-${c.regional.nombre ?? c.regional.abreviacion}`,
        host: n.host ?? `${n.tienda.codigoTienda} · ${n.tienda.nombre}`,
        numero: n.numero ?? "",
        pos: n.pos,
        desde: n.primerCorte.fechaHora,
        dias: Math.round((diaCorte - inicioDelDia(n.primerCorte.fechaHora)) / DIA),
        estado: n.estadoMonitoreo,
        coordinador: coordinadorDe(c.regionalId),
        observaciones: observaciones || SIN_DATO.observaciones,
        ticket: n.ticket || SIN_DATO.ticket,
        responsable: n.responsable || SIN_DATO.responsable,
      };
    })
    .sort((a, b) => b.dias - a.dias || a.host.localeCompare(b.host) || a.pos - b.pos);

  return {
    corte: { id: corte.id, fechaHora: corte.fechaHora },
    tipo: esManana ? "manana" : "tarde",
    corteManana: esManana ? null : primeroDelDia,
    total,
    porCoordinador,
    porRegional,
    detalle,
    tiendasSinPuestos,
    grafica: esManana ? await serieMananas(corte) : null,
    graficaManana: await serieMananas(corte, "manana"),
    graficaTarde: await serieMananas(corte, "tarde"),
  };
}

// ---------- El correo ----------

export const ASUNTO = "Informe general POS defectuosas";
export const SALUDO = "%%SALUDO%%"; // se cambia por el saludo que escribe el gestor
export const CID_GRAFICA = "grafica-pos";
// Ancho con que se ve la gráfica en el correo: crece con los días (la misma fórmula de frontend/src/lib/grafica.js)
const anchoGrafica = (dias) => Math.min(900, Math.max(360, 110 + dias * 56));
const ROLES_DESTINO = ["analista", "coordinador", "subgerencia"];

export function saludoSugerido(datos) {
  return datos.tipo === "manana"
    ? "Buenos días, comparto informe general de POS defectuosas y offline."
    : `Buenas tardes, actualizo información, se pasa de ${datos.total.manana} a ${datos.total.inoperativos} POS.`;
}

const AZUL = "#0b1a3a";
const ESTILO_TABLA = "border-collapse:collapse;font-family:Calibri,Arial,sans-serif;font-size:10pt;margin:6px 0 14px";
const ESTILO_TH = `background:${AZUL};color:#ffffff;border:1px solid #8a94a6;padding:4px 8px;text-align:center`;
const ESTILO_TD = "border:1px solid #8a94a6;padding:3px 8px";
const ESTILO_TOTAL = `${ESTILO_TD};font-weight:bold;background:#e8ecf4`;

// Evita que un texto con < o & dañe el HTML
export const escapar = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const pct = (v) => (v === null ? "Sin dato" : `${v.toFixed(2)}%`);
const fechaCorta = (v) => { const d = new Date(v); return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`; };

// Tabla con estilos en línea (como los acepta Outlook); los números se alinean a la derecha
function tabla(encabezados, filas, total) {
  const celda = (v, estilo) => `<td style="${estilo}${typeof v === "number" ? ";text-align:right" : ""}">${escapar(v)}</td>`;
  return [
    `<table style="${ESTILO_TABLA}">`,
    `<tr>${encabezados.map((e) => `<th style="${ESTILO_TH}">${escapar(e)}</th>`).join("")}</tr>`,
    ...filas.map((f) => `<tr>${f.map((v) => celda(v, ESTILO_TD)).join("")}</tr>`),
    total ? `<tr>${total.map((v) => celda(v, ESTILO_TOTAL)).join("")}</tr>` : "",
    "</table>",
  ].join("");
}
// La misma tabla en texto plano, para los programas de correo que no muestran HTML
const tablaTexto = (encabezados, filas, total) => [encabezados, ...filas, ...(total ? [total] : [])].map((f) => f.join("\t")).join("\n");

const DETALLE = ["FORMAT", "HOST", "NUMBER", "POS", "DEFECTUOSA DESDE:", "DIAS DE INDISPONIBILIDAD", "STATUS", "COORDINADOR", "OBSERVACIONES", "TICKET", "RESPONSABLE"];
const INDICADOR = (primera) => [primera, "PUESTOS POS", "PUESTOS POS INOPERATIVOS", "% INOPERATIVO"];

// Arma { asunto, html, texto } del correo. El saludo queda como SALUDO para cambiarlo después.
export function armarCorreo(datos) {
  const t = datos.total;
  const totalIndicador = ["Total general", t.puestos, t.inoperativos, pct(t.porcentaje)];
  const partes = [[`<p>${SALUDO}</p>`, SALUDO]];

  if (datos.tipo === "manana") {
    partes.push([`<p><img src="cid:${CID_GRAFICA}" width="${anchoGrafica(datos.grafica?.barras.length ?? 0)}" alt="POS defectuosas cada mañana"></p>`, "[Gráfica: POS defectuosas cada mañana]"]);
    partes.push(["<p>Comparto indicador de indisponibilidad</p>", "Comparto indicador de indisponibilidad"]);
    const coord = datos.porCoordinador.map((c) => [c.coordinador, c.puestos, c.inoperativos, pct(c.porcentaje)]);
    const reg = datos.porRegional.map((r) => [r.regional, r.puestos, r.inoperativos, pct(r.porcentaje)]);
    partes.push([tabla(INDICADOR("COORDINADOR"), coord, totalIndicador), tablaTexto(INDICADOR("COORDINADOR"), coord, totalIndicador)]);
    partes.push([tabla(INDICADOR("REGIONAL"), reg, totalIndicador), tablaTexto(INDICADOR("REGIONAL"), reg, totalIndicador)]);
  } else {
    const enc = ["COORDINADOR", "POS DEFECTUOSAS MAÑANA", "POS DEFECTUOSAS TARDE", "DIFERENCIA"];
    const filas = datos.porCoordinador.map((c) => [c.coordinador, c.manana, c.inoperativos, c.diferencia]);
    const total = ["TOTAL", t.manana, t.inoperativos, t.diferencia];
    partes.push([tabla(enc, filas, total), tablaTexto(enc, filas, total)]);
    partes.push([tabla(INDICADOR("COORDINADOR"), [], totalIndicador), tablaTexto(INDICADOR("COORDINADOR"), [], totalIndicador)]);
  }

  const detalle = datos.detalle.map((d) => [d.formato, d.host, d.numero, d.pos, fechaCorta(d.desde), d.dias, d.estado, d.coordinador, d.observaciones, d.ticket, d.responsable]);
  partes.push(["<p>Comparto detalles</p>", "Comparto detalles"]);
  partes.push(detalle.length
    ? [tabla(DETALLE, detalle), tablaTexto(DETALLE, detalle)]
    : ["<p>No hay POS defectuosas ni offline en este corte.</p>", "No hay POS defectuosas ni offline en este corte."]);
  partes.push(["<p>Cordialmente.</p>", "Cordialmente."]);

  return {
    asunto: datos.tipo === "tarde" ? `RE: ${ASUNTO}` : ASUNTO,
    html: `<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#000">${partes.map((p) => p[0]).join("")}</div>`,
    texto: partes.map((p) => p[1]).join("\n\n"),
  };
}

// Quién recibe el informe: analistas, coordinadores y subgerencia, también los inactivos temporalmente
// (así lo tienen en su correo cuando vuelvan). Solo se excluye a los inactivos definitivamente.
export async function destinatarios() {
  return prisma.usuario.findMany({
    where: { rol: { in: ROLES_DESTINO }, inactivoDefinitivoEn: null },
    select: { correo: true, rol: true },
  });
}

// Envía el informe de un corte. Primero deja el registro del envío (así no se envía dos veces)
// y si el correo falla, lo borra para que se pueda intentar de nuevo.
export async function enviarInforme({ corteId, saludo, imagen, usuarioId }) {
  const datos = await datosCorreo(corteId);
  if (!datos) throw { status: 404, error: "Corte no encontrado" };
  const para = await destinatarios();
  if (!para.length) throw { status: 400, error: "No hay analistas, coordinadores ni subgerentes activos para enviar el informe" };

  let adjuntos;
  if (datos.tipo === "manana") {
    const base64 = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(imagen ?? "")?.[1];
    if (!base64) throw { status: 400, error: "Falta la gráfica del informe" };
    adjuntos = [{ filename: "pos-defectuosas.png", content: Buffer.from(base64, "base64"), cid: CID_GRAFICA }];
  }

  // El de la tarde responde al de la mañana, si ese se envió desde ITOM
  const envioManana = datos.corteManana
    ? await prisma.envioInformePos.findUnique({ where: { corteId: datos.corteManana.id }, select: { messageId: true } })
    : null;

  const correo = armarCorreo(datos);
  const texto = String(saludo ?? "").trim().slice(0, 300) || saludoSugerido(datos);
  let envio;
  try {
    envio = await prisma.envioInformePos.create({
      data: { corteId, tipo: datos.tipo, asunto: correo.asunto, saludo: texto, destinatarios: para.length, enviadoPorId: usuarioId },
    });
  } catch (err) {
    if (err.code === "P2002") throw { status: 409, error: "El informe de este corte ya se envió" };
    throw err;
  }

  try {
    const messageId = await enviarCorreo({
      para: para.map((u) => u.correo),
      asunto: correo.asunto,
      texto: correo.texto.replace(SALUDO, texto),
      html: correo.html.replace(SALUDO, escapar(texto)),
      adjuntos,
      respondeA: envioManana?.messageId ?? undefined,
    });
    await prisma.envioInformePos.update({ where: { id: envio.id }, data: { messageId } });
  } catch (err) {
    await prisma.envioInformePos.delete({ where: { id: envio.id } });
    console.error(err);
    throw { status: 502, error: "No se pudo enviar el correo. Revisa que el servidor de correo esté encendido" };
  }
  return { destinatarios: para.length };
}