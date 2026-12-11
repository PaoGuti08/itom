import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requiereSesion, requiereRol } from "../lib/auth.js";

// Importación de la exportación de Intune (RF03, CU03).
// El gestor sube el archivo de dispositivos que descarga de Intune (computadores y celulares). ITOM normaliza
// seriales e IMEI, reporta los duplicados del archivo y las diferencias frente a ITOM, y con la confirmación
// actualiza el último inicio de sesión (RF05) y el IMEI que falte. No crea activos: un equipo entra a ITOM por su
// entrada o por un despacho (RN02); los que solo están en Intune quedan en el reporte para regularizarlos.
const router = Router();
router.use(requiereSesion, requiereRol("gestor"));

const MAX_FILAS = 20000;
// Valores de relleno que traen algunos equipos en lugar del serial (no cuentan como serial)
const RELLENO = new Set(["SYSTEMSERIALNUMBER", "TOBEFILLEDBYOEM", "DEFAULTSTRING", "0", "NONE", "NA", "N/A", "UNKNOWN", "123456789"]);
// Tipos de equipo que Intune administra: los que se comparan para ver cuáles faltan en Intune
const TIPOS_INTUNE = ["COMPUTADOR ESCRITORIO", "COMPUTADOR PORTATIL", "CELULAR"];

export const normalizarSerial = (v) => String(v ?? "").toUpperCase().replace(/\s+/g, "");
export const normalizarImei = (v) => {
  const d = String(v ?? "").replace(/\D/g, "");
  return d.length === 15 ? d : null;
};
// "2026-12-01T08:30:00", "2026-12-01 08:30" o "01/12/2026 08:30" (hora de Colombia, como el resto de ITOM)
function fechaHora(v) {
  const t = String(v ?? "").trim();
  if (!t) return null;
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(t);
  const d = m ? new Date(Date.UTC(+m[3], +m[2] - 1, +m[1], +(m[4] ?? 0), +(m[5] ?? 0)))
    : new Date(/^\d{4}-\d{2}-\d{2}/.test(t) ? `${t.replace(" ", "T").slice(0, 19)}${t.length === 10 ? "T00:00:00" : ""}Z` : t);
  return Number.isNaN(d.getTime()) ? null : d;
}
const texto = (v, max) => (String(v ?? "").trim() ? String(v).trim().slice(0, max) : null);

// Revisa el archivo y lo compara con ITOM. Devuelve el reporte y los cambios que se harían.
async function analizar(filas) {
  const vistos = new Map();
  const duplicados = [];
  const sinSerial = [];
  const validas = [];
  for (const f of filas) {
    const serial = normalizarSerial(f.serial);
    if (!serial || RELLENO.has(serial.replace(/[^A-Z0-9/]/g, ""))) { sinSerial.push({ fila: f.fila, serial: f.serial ?? "" }); continue; }
    if (vistos.has(serial)) { duplicados.push({ fila: f.fila, serial, primeraFila: vistos.get(serial) }); continue; }
    vistos.set(serial, f.fila);
    validas.push({ fila: f.fila, serial, imei: normalizarImei(f.imei), usuario: texto(f.usuario, 120), ultimoIngreso: fechaHora(f.ultimoIngreso), nombre: texto(f.nombre, 80), modelo: texto(f.modelo, 80) });
  }

  const enItom = new Map();
  const seriales = validas.map((v) => v.serial);
  for (let i = 0; i < seriales.length; i += 5000) {
    const lote = await prisma.activo.findMany({
      where: { serial: { in: seriales.slice(i, i + 5000) } },
      select: { id: true, serial: true, imei: true, ultimoLoginFecha: true, regional: { select: { abreviacion: true } } },
    });
    for (const a of lote) enItom.set(a.serial, a);
  }
  const imeis = validas.map((v) => v.imei).filter(Boolean);
  const duenoImei = new Map((await prisma.activo.findMany({ where: { imei: { in: imeis } }, select: { serial: true, imei: true } })).map((a) => [a.imei, a.serial]));

  const coinciden = [];
  const soloIntune = [];
  const diferencias = [];
  const imeiEnArchivo = new Map();
  for (const v of validas) {
    // Un IMEI que ya trajo otra fila del archivo no se usa: se reporta
    if (v.imei && imeiEnArchivo.has(v.imei)) {
      diferencias.push({ fila: v.fila, serial: v.serial, motivo: `El IMEI ${v.imei} está repetido en el archivo (fila ${imeiEnArchivo.get(v.imei)})` });
      v.imei = null;
    } else if (v.imei) imeiEnArchivo.set(v.imei, v.fila);
    const a = enItom.get(v.serial);
    if (!a) { soloIntune.push({ fila: v.fila, serial: v.serial, imei: v.imei, nombre: v.nombre, modelo: v.modelo, usuario: v.usuario }); continue; }
    const cambios = {};
    if (v.usuario && v.ultimoIngreso && (!a.ultimoLoginFecha || v.ultimoIngreso > a.ultimoLoginFecha)) {
      cambios.ultimoLoginUsuario = v.usuario;
      cambios.ultimoLoginFecha = v.ultimoIngreso;
    }
    if (v.imei && v.imei !== a.imei) {
      const otro = duenoImei.get(v.imei);
      if (otro && otro !== v.serial) diferencias.push({ fila: v.fila, serial: v.serial, motivo: `El IMEI ${v.imei} está registrado en ITOM con el serial ${otro}` });
      else if (a.imei) diferencias.push({ fila: v.fila, serial: v.serial, motivo: `IMEI distinto: Intune ${v.imei}, ITOM ${a.imei}` });
      else cambios.imei = v.imei;
    }
    coinciden.push({ id: a.id, serial: v.serial, regional: a.regional?.abreviacion ?? null, cambios });
  }

  // Equipos de ITOM que Intune debería tener y no están en el archivo (sin los retirados)
  const faltanEnIntune = await prisma.activo.findMany({
    where: { estado: { not: "retirado" }, serial: { notIn: seriales }, modelo: { tipo: { nombre: { in: TIPOS_INTUNE } } } },
    select: { serial: true, estado: true, responsable: true, modelo: { select: { modelo: true, tipo: { select: { nombre: true } } } }, regional: { select: { abreviacion: true } } },
    orderBy: { serial: "asc" },
  });

  return {
    resumen: {
      filas: filas.length, validas: validas.length, sinSerial: sinSerial.length, duplicados: duplicados.length,
      coinciden: coinciden.length, actualizar: coinciden.filter((c) => Object.keys(c.cambios).length).length,
      soloIntune: soloIntune.length, faltanEnIntune: faltanEnIntune.length, diferencias: diferencias.length,
      conciliacion: validas.length + faltanEnIntune.length ? Math.round((coinciden.length / (validas.length + faltanEnIntune.length)) * 1000) / 10 : null,
    },
    duplicados, sinSerial, soloIntune, diferencias,
    faltanEnIntune: faltanEnIntune.map((a) => ({ serial: a.serial, tipo: a.modelo.tipo.nombre, modelo: a.modelo.modelo, estado: a.estado, regional: a.regional?.abreviacion ?? null, responsable: a.responsable })),
    coinciden,
  };
}

// POST /api/intune { archivo, filas: [{ fila, serial, imei, usuario, ultimoIngreso, nombre, modelo }], confirmar }
// Sin confirmar devuelve la vista previa; con confirmar aplica los cambios en una transacción.
router.post("/", async (req, res) => {
  const filas = Array.isArray(req.body.filas) ? req.body.filas : [];
  if (!filas.length) return res.status(400).json({ error: "El archivo no tiene filas" });
  if (filas.length > MAX_FILAS) return res.status(400).json({ error: `El archivo tiene ${filas.length} filas; el máximo es ${MAX_FILAS}` });
  const r = await analizar(filas);
  let actualizados = 0;
  if (req.body.confirmar) {
    const cambios = r.coinciden.filter((c) => Object.keys(c.cambios).length);
    for (let i = 0; i < cambios.length; i += 500) {
      await prisma.$transaction(cambios.slice(i, i + 500).map((c) => prisma.activo.update({ where: { id: c.id }, data: c.cambios })));
    }
    actualizados = cambios.length;
  }
  const corto = (l) => l.slice(0, 1000);
  res.json({
    archivo: texto(req.body.archivo, 120), confirmado: Boolean(req.body.confirmar), actualizados, resumen: r.resumen,
    duplicados: corto(r.duplicados), sinSerial: corto(r.sinSerial), soloIntune: corto(r.soloIntune),
    diferencias: corto(r.diferencias), faltanEnIntune: corto(r.faltanEnIntune),
  });
});

export default router;
