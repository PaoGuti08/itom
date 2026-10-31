import { prisma } from "./prisma.js";
import { hoyColombia } from "./destino.js";

export const MAX_FILAS = 2000;

// "Computador  portátil " -> "COMPUTADOR PORTATIL": sin tildes, en mayúsculas y sin espacios de sobra
export function normalizar(valor) {
  return String(valor ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toUpperCase()
    .trim()
    .replace(/\s+/g, " ");
}

// Acepta "2026-10-15", "2026-10-15T00:00:00.000Z" (fecha de Excel) o "15/10/2026"
export function leerFecha(valor) {
  const t = String(valor ?? "").trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return fechaValida(+m[1], +m[2], +m[3]);
  m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return fechaValida(+m[3], +m[2], +m[1]);
  return null;
}

function fechaValida(anio, mes, dia) {
  const f = new Date(Date.UTC(anio, mes - 1, dia));
  return f.getUTCMonth() === mes - 1 && f.getUTCDate() === dia ? f : null;
}

// Revisa las filas del Excel (o del formulario) sin guardar nada.
// Cada fila queda con sus errores (impiden importar) y avisos (solo informan).
export async function validarFilas(filasEntrada, alcanceIds) {
  const [regionales, tipos, modelos, cedis] = await Promise.all([
    prisma.regional.findMany({ select: { id: true, abreviacion: true, codigo: true } }),
    prisma.tipoEquipo.findMany({ select: { id: true, nombre: true } }),
    prisma.modeloEquipo.findMany({ select: { id: true, tipoId: true, modelo: true } }),
    prisma.sede.findMany({ where: { tipo: "cedi" }, select: { id: true, regionalId: true } }),
  ]);
  const hoy = hoyColombia();

  const filas = filasEntrada.map((f, i) => {
    const fila = {
      fila: f.fila ?? i + 2, // en Excel la fila 1 son los encabezados
      regional: normalizar(f.regional),
      guia: String(f.guia ?? "").trim().toUpperCase(),
      fecha: null,
      tipo: normalizar(f.tipo),
      modelo: String(f.modelo ?? "").trim(),
      serial: normalizar(f.serial).replace(/ /g, ""),
      errores: [],
      avisos: [],
    };

    const regional = regionales.find((r) => r.abreviacion === fila.regional || r.codigo === fila.regional);
    if (!regional) fila.errores.push("Regional no existe");
    else {
      fila.regionalId = regional.id;
      fila.regional = regional.abreviacion;
      fila.sedeId = cedis.find((s) => s.regionalId === regional.id)?.id;
      if (!fila.sedeId) fila.errores.push("La regional no tiene CEDI");
      if (alcanceIds && !alcanceIds.includes(regional.id)) fila.errores.push("No tiene permiso en esa regional");
    }

    if (!fila.guia) fila.errores.push("Falta la guía");
    else if (fila.guia.length > 40) fila.errores.push("Guía demasiado larga");

    const fecha = leerFecha(f.fecha);
    if (!fecha) fila.errores.push("Fecha no válida");
    else if (fecha > hoy) fila.errores.push("Fecha futura");
    else fila.fecha = fecha.toISOString().slice(0, 10);

    const tipo = tipos.find((t) => normalizar(t.nombre) === fila.tipo);
    if (!tipo) fila.errores.push("Tipo de activo no reconocido");
    else fila.tipoId = tipo.id;

    if (!fila.modelo) fila.errores.push("Falta el modelo");
    else if (tipo) {
      const modelo = modelos.find((m) => m.tipoId === tipo.id && normalizar(m.modelo) === normalizar(fila.modelo));
      if (modelo) fila.modeloId = modelo.id;
      else fila.avisos.push("Modelo nuevo: se creará");
    }

    if (!fila.serial) fila.errores.push("Falta el serial");
    else if (fila.serial.length > 40) fila.errores.push("Serial demasiado largo");
    return fila;
  });

  // Seriales repetidos dentro del mismo archivo
  const vistos = new Map();
  for (const f of filas) {
    if (!f.serial) continue;
    if (vistos.has(f.serial)) f.errores.push(`Serial repetido en la fila ${vistos.get(f.serial)}`);
    else vistos.set(f.serial, f.fila);
  }

  // Seriales que ya son activos o que ya vienen en camino en otro despacho
  const seriales = [...vistos.keys()];
  const [activos, pendientes] = await Promise.all([
    prisma.activo.findMany({ where: { serial: { in: seriales } }, select: { serial: true } }),
    prisma.despachoItem.findMany({ where: { serial: { in: seriales }, estado: "pendiente" }, select: { serial: true } }),
  ]);
  for (const f of filas) {
    if (activos.some((a) => a.serial === f.serial)) f.errores.push("Ya existe un activo con ese serial");
    if (pendientes.some((p) => p.serial === f.serial)) f.errores.push("Ya viene en otro despacho");
  }

  // Una guía es un solo envío: misma fecha y no importada antes
  const guias = new Map();
  for (const f of filas) {
    if (!f.regionalId || !f.guia) continue;
    const clave = `${f.regionalId}|${f.guia}`;
    if (!guias.has(clave)) guias.set(clave, f);
    else if (guias.get(clave).fecha !== f.fecha) f.errores.push("La guía tiene otra fecha en una fila anterior");
  }
  const existentes = await prisma.despacho.findMany({
    where: { OR: [...guias.values()].map((f) => ({ regionalId: f.regionalId, guia: f.guia })) },
    select: { regionalId: true, guia: true },
  });
  for (const f of filas) {
    if (existentes.some((e) => e.regionalId === f.regionalId && e.guia === f.guia)) f.errores.push("La guía ya fue registrada");
  }

  const resumen = {
    filas: filas.length,
    conErrores: filas.filter((f) => f.errores.length).length,
    despachos: guias.size,
    modelosNuevos: new Set(filas.filter((f) => f.avisos.length).map((f) => `${f.tipoId}|${normalizar(f.modelo)}`)).size,
  };
  return { filas, resumen };
}