import { prisma } from "./prisma.js";
import { filtroRegional } from "./alcance.js";

const DIA = 86400000;
export const DIAS_CRITICOS = 9; // desde 9 días en falla el POS se resalta

// Fecha local como texto AAAA-MM-DD
export function clave(f) {
  const d = new Date(f);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function sumarDias(f, n) {
  const r = new Date(f);
  r.setDate(r.getDate() + n);
  return r;
}

// Recibe "AAAA-MM-DD" y devuelve el lunes 00:00 de esa semana (o null si la fecha no sirve)
export function lunesDe(texto) {
  const [a, m, d] = String(texto ?? "").split("-").map(Number);
  if (!a || !m || !d) return null;
  const f = new Date(a, m - 1, d);
  if (isNaN(f) || f.getDate() !== d) return null;
  return sumarDias(f, -((f.getDay() + 6) % 7)); // lunes = 0 ... domingo = 6
}

// Devuelve una función que dice el coordinador de una regional (RF08)
export async function coordinadoresPorRegional(regionalIds) {
  const coordinadores = await prisma.usuario.findMany({
    where: { rol: "coordinador", activo: true, regionales: { some: { regionalId: { in: regionalIds } } } },
    select: { nombre: true, regionales: { select: { regionalId: true } } },
  });
  return (regionalId) =>
    coordinadores
      .filter((c) => c.regionales.some((r) => r.regionalId === regionalId))
      .map((c) => c.nombre)
      .join(", ") || "Sin coordinador";
}

// Informe semanal de POS (CU12, RF17): un solo total, calculado con los cortes guardados
export async function informeSemanal(lunes, usuarioId) {
  const inicio = lunes;
  const fin = sumarDias(lunes, 7);
  const ahora = new Date();

  const cortes = await prisma.cortePos.findMany({
    where: { fechaHora: { gte: inicio, lt: fin } },
    orderBy: { fechaHora: "asc" },
    select: { id: true, fechaHora: true },
  });

  // Días de la semana: cuántos cortes tuvo cada uno
  const dias = Array.from({ length: 7 }, (_, i) => sumarDias(inicio, i));
  const cortesDelDia = (dia) => cortes.filter((c) => clave(c.fechaHora) === clave(dia));
  const enCurso = fin > ahora;
  const sinCorte = dias.filter((d) => d <= ahora && cortesDelDia(d).length === 0).map(clave);

  // Novedades que aparecen en los cortes de la semana, dentro del alcance del usuario
  const centro = await filtroRegional(usuarioId);
  const detalles = await prisma.detalleCorte.findMany({
    where: { corteId: { in: cortes.map((c) => c.id) }, novedad: { tienda: { centro } } },
    select: { corteId: true, novedadId: true, clasificacion: true },
  });
  const novedades = await prisma.novedadPos.findMany({
    where: { id: { in: [...new Set(detalles.map((d) => d.novedadId))] } },
    include: {
      tienda: { select: { codigoTienda: true, nombre: true, estado: true, centro: { select: { regionalId: true, regional: { select: { abreviacion: true } } } } } },
      primerCorte: { select: { fechaHora: true } },
      corteRecuperado: { select: { fechaHora: true } },
    },
  });
  const coordinadorDe = await coordinadoresPorRegional([...new Set(novedades.map((n) => n.tienda.centro.regionalId))]);

  // Los días en falla se cuentan hasta que se recuperó o hasta el último corte de la semana
  const cierre = cortes.at(-1)?.fechaHora ?? inicio;
  const detalle = novedades
    .map((n) => {
      const desde = n.primerCorte.fechaHora;
      const recuperada = n.corteRecuperado && n.corteRecuperado.fechaHora < fin ? n.corteRecuperado.fechaHora : null;
      const dias = Math.max(0, Math.floor(((recuperada ?? cierre) - desde) / DIA));
      return {
        tienda: n.tienda.codigoTienda,
        nombreTienda: n.tienda.nombre,
        regional: n.tienda.centro.regional.abreviacion,
        coordinador: coordinadorDe(n.tienda.centro.regionalId),
        pos: n.pos,
        estadoMonitoreo: n.estadoMonitoreo,
        tiendaTemporal: n.tienda.estado === "CT",
        nueva: desde >= inicio,
        desde,
        recuperadaEn: recuperada,
        sigueEnFalla: !recuperada,
        dias,
        causa: n.causa,
        ticket: n.ticket,
      };
    })
    .sort((a, b) => b.dias - a.dias || a.tienda.localeCompare(b.tienda) || a.pos - b.pos);

  // POS en falla por día: se toma el último corte de cada día
  const porDia = dias.map((d) => {
    const delDia = cortesDelDia(d);
    const ultimo = delDia.at(-1);
    const enFalla = ultimo
      ? detalles.filter((x) => x.corteId === ultimo.id && x.clasificacion !== "recuperado").length
      : null;
    return { fecha: clave(d), cortes: delDia.length, enFalla };
  });
  const conDato = porDia.filter((d) => d.enFalla !== null);
  const maximo = conDato.reduce((m, d) => (!m || d.enFalla > m.enFalla ? d : m), null);

  // Una fila por coordinador
  const grupos = new Map();
  for (const d of detalle) {
    const g = grupos.get(d.coordinador) ?? { coordinador: d.coordinador, total: 0, siguen: 0, recuperados: 0, criticos: 0, sumaDias: 0 };
    g.total++;
    g.sumaDias += d.dias;
    if (d.sigueEnFalla) g.siguen++;
    else g.recuperados++;
    if (d.sigueEnFalla && d.dias >= DIAS_CRITICOS) g.criticos++;
    grupos.set(d.coordinador, g);
  }
  const porCoordinador = [...grupos.values()]
    .map(({ sumaDias, ...g }) => ({ ...g, promedioDias: Math.round((sumaDias / g.total) * 10) / 10 }))
    .sort((a, b) => b.total - a.total || a.coordinador.localeCompare(b.coordinador));

  const cuenta = (f) => detalle.filter(f).length;
  return {
    semana: { desde: clave(inicio), hasta: clave(sumarDias(inicio, 6)) },
    cortes: cortes.length,
    enCurso,
    sinCorte,
    incompleto: enCurso || sinCorte.length > 0,
    resumen: {
      total: detalle.length,
      nuevos: cuenta((d) => d.nueva),
      venianDeAntes: cuenta((d) => !d.nueva),
      recuperados: cuenta((d) => !d.sigueEnFalla),
      siguenEnFalla: cuenta((d) => d.sigueEnFalla),
      criticos: cuenta((d) => d.sigueEnFalla && d.dias >= DIAS_CRITICOS),
      tiendasTemporales: new Set(detalle.filter((d) => d.tiendaTemporal).map((d) => d.tienda)).size,
      promedioDiario: conDato.length ? Math.round((conDato.reduce((s, d) => s + d.enFalla, 0) / conDato.length) * 10) / 10 : 0,
      maximoDiario: maximo ? { fecha: maximo.fecha, enFalla: maximo.enFalla } : null,
    },
    porDia,
    porCoordinador,
    detalle,
  };
}