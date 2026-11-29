import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requiereSesion, requiereRol } from "../lib/auth.js";
import { regionalesPermitidas } from "../lib/alcance.js";
import { coordinadoresPorRegional } from "../lib/informe.js";

// CU11 Tablero de indicadores (RF15), versión básica.
// Calcula en vivo los indicadores de calidad de datos y trazabilidad que ITOM puede medir con su propia base
// (I4, I6, I7 e I8) y el estado de la operación (activos, renovación y POS en falla).
// I1, I2 e I3 son tiempos de trabajo: se miden en la validación (OE4), no en el tablero.
const router = Router();
router.use(requiereSesion, requiereRol("gestor", "subgerencia", "coordinador", "invitado"));

const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);

router.get("/", async (req, res) => {
  const permitidas = await regionalesPermitidas(req.usuario.sub);
  const ids = permitidas ?? (await prisma.regional.findMany({ select: { id: true } })).map((r) => r.id);

  const [i4] = await prisma.$queryRaw`
    SELECT count(*)::int AS registros, count(DISTINCT upper(regexp_replace(serial, '\\s', '', 'g')))::int AS distintos
      FROM activo WHERE regional_id = ANY(${ids})`;
  const [i8] = await prisma.$queryRaw`
    SELECT count(*)::int AS salidas,
           count(*) FILTER (WHERE EXISTS (SELECT 1 FROM movimiento e WHERE e.activo_id = m.activo_id AND e.tipo = 'entrada' AND e.fecha <= m.fecha))::int AS con_entrada
      FROM movimiento m JOIN activo a ON a.id = m.activo_id
     WHERE m.tipo <> 'entrada' AND a.regional_id = ANY(${ids})`;
  const [i6] = await prisma.$queryRaw`
    SELECT count(*)::int AS solicitudes, count(*) FILTER (WHERE coalesce(trim(ticket), '') <> '')::int AS con_ticket
      FROM solicitud_celular WHERE estado <> 'borrador' AND regional_id = ANY(${ids})`;
  const [i6c] = await prisma.$queryRaw`
    SELECT count(*)::int AS solicitudes, count(*) FILTER (WHERE coalesce(trim(ticket), '') <> '')::int AS con_ticket,
           count(*) FILTER (WHERE estado IN ('abierta', 'en_compra', 'recibida'))::int AS abiertas,
           count(*) FILTER (WHERE motivo = 'renovacion_obsolescencia' AND estado <> 'anulada')::int AS renovacion
      FROM solicitud WHERE regional_id = ANY(${ids})`;
  const [i7c] = await prisma.$queryRaw`
    SELECT coalesce(sum(s.cantidad), 0)::int AS unidades,
           coalesce(sum((SELECT count(*) FROM entrega_solicitud e WHERE e.solicitud_id = s.id)), 0)::int AS recibidas,
           coalesce(sum((SELECT count(*) FROM entrega_solicitud e WHERE e.solicitud_id = s.id AND e.fecha_entrega IS NOT NULL)), 0)::int AS entregadas
      FROM solicitud s WHERE s.orden_compra_id IS NOT NULL AND s.estado <> 'anulada' AND s.regional_id = ANY(${ids})`;
  const [conec] = await prisma.$queryRaw`
    SELECT count(*) FILTER (WHERE c.estado <> 'cerrado')::int AS abiertos,
           count(*) FILTER (WHERE c.estado <> 'cerrado' AND coalesce(c.fecha_ultimo_avance, c.fecha_apertura) < now() - interval '4 hours')::int AS sin_avance,
           count(*) FILTER (WHERE c.fecha_cierre >= date_trunc('month', now()))::int AS cerrados_mes,
           coalesce(round(avg(extract(epoch FROM c.fecha_cierre - c.fecha_apertura) / 60) FILTER (WHERE c.fecha_cierre >= date_trunc('month', now()))), 0)::int AS minutos_promedio
      FROM caso c JOIN tienda t ON t.id = c.tienda_id JOIN centro ce ON ce.id = t.centro_id WHERE ce.regional_id = ANY(${ids})`;
  const [i7] = await prisma.$queryRaw`
    SELECT count(*)::int AS unidades, count(*) FILTER (WHERE i.estado <> 'pendiente')::int AS recibidas
      FROM despacho_item i JOIN despacho d ON d.id = i.despacho_id WHERE d.regional_id = ANY(${ids})`;

  const porEstado = await prisma.activo.groupBy({ by: ["estado"], where: { regionalId: { in: ids } }, _count: { _all: true } });
  const [renov] = await prisma.$queryRaw`
    SELECT count(*)::int AS total FROM v_candidatos_renovacion v JOIN activo a ON a.id = v.id WHERE a.regional_id = ANY(${ids})`;

  // POS en falla en el último corte, por coordinador, y serie de los últimos 14 cortes
  const cortes = await prisma.cortePos.findMany({ orderBy: { fechaHora: "desc" }, take: 14, select: { id: true, fechaHora: true } });
  const conteos = cortes.length
    ? await prisma.detalleCorte.findMany({
        where: { corteId: { in: cortes.map((c) => c.id) }, clasificacion: { not: "recuperado" }, novedad: { tienda: { centro: { regionalId: { in: ids } } } } },
        select: { corteId: true, novedad: { select: { tienda: { select: { centro: { select: { regionalId: true } } } } } } },
      })
    : [];
  const serie = cortes.map((c) => ({ fecha: c.fechaHora, enFalla: conteos.filter((x) => x.corteId === c.id).length })).reverse();
  const ultimo = cortes[0];
  const coordinadorDe = await coordinadoresPorRegional(ids);
  const porCoordinador = new Map();
  for (const x of conteos.filter((x) => ultimo && x.corteId === ultimo.id)) {
    const c = coordinadorDe(x.novedad.tienda.centro.regionalId);
    porCoordinador.set(c, (porCoordinador.get(c) ?? 0) + 1);
  }

  res.json({
    alcance: permitidas === null ? "Nacional" : `${ids.length} regional(es)`,
    indicadores: [
      { id: "I4", nombre: "Seriales duplicados", valor: pct(i4.registros - i4.distintos, i4.registros), unidad: "%", meta: "0 %", lineaBase: "32 %", detalle: `${i4.registros - i4.distintos} de ${i4.registros} registros` },
      { id: "I6", nombre: "Solicitudes con ticket", valor: pct(i6.con_ticket + i6c.con_ticket, i6.solicitudes + i6c.solicitudes), unidad: "%", meta: "100 %", lineaBase: "49 %", detalle: `${i6.con_ticket + i6c.con_ticket} de ${i6.solicitudes + i6c.solicitudes} solicitudes (compras y celulares)` },
      { id: "I7", nombre: "Equipos despachados con recepción registrada", valor: pct(i7.recibidas, i7.unidades), unidad: "%", meta: "100 %", lineaBase: "0 %", detalle: `${i7.recibidas} de ${i7.unidades} unidades` },
      { id: "I7b", nombre: "Compras con recepción registrada", valor: pct(i7c.recibidas, i7c.unidades), unidad: "%", meta: "100 %", lineaBase: "0 %", detalle: `${i7c.recibidas} de ${i7c.unidades} unidades en órdenes de compra` },
      { id: "I8", nombre: "Salidas con entrada previa", valor: pct(i8.con_entrada, i8.salidas), unidad: "%", meta: "100 %", lineaBase: "59 %", detalle: `${i8.con_entrada} de ${i8.salidas} movimientos` },
    ],
    activos: {
      total: porEstado.reduce((s, e) => s + e._count._all, 0),
      porEstado: Object.fromEntries(porEstado.map((e) => [e.estado, e._count._all])),
      candidatosRenovacion: renov.total,
    },
    compras: {
      conTicket: pct(i6c.con_ticket, i6c.solicitudes), abiertas: i6c.abiertas, renovacion: i6c.renovacion,
      unidadesEnCompra: i7c.unidades, unidadesRecibidas: i7c.recibidas, unidadesEntregadas: i7c.entregadas, recepcion: pct(i7c.recibidas, i7c.unidades),
    },
    conectividad: {
      casosAbiertos: conec.abiertos, sinAvance: conec.sin_avance, cerradosMes: conec.cerrados_mes, minutosPromedio: conec.minutos_promedio,
    },
    pos: {
      ultimoCorte: ultimo?.fechaHora ?? null,
      enFalla: serie.at(-1)?.enFalla ?? 0,
      porCoordinador: [...porCoordinador].map(([coordinador, total]) => ({ coordinador, total })).sort((a, b) => b.total - a.total),
      serie,
    },
  });
});

export default router;
