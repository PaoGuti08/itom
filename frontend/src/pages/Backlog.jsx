import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api.js";
import { fecha, hoy } from "../formato.js";
import { descargarExcel, leerExcel } from "../lib/excel.js";
import { useSesion } from "../sesion.jsx";
import Encabezado from "../components/Encabezado.jsx";
import { N } from "../components/GraficasInforme.jsx";

// CU13 Backlog de la mesa de ayuda (RF18): el gestor sube cada día el reporte general de casos y ITOM arma
// las mismas hojas del libro de casos: Indicadores generales, Indicadores mes anterior, Indicadores por asistente,
// Tablas Top 10 (reporte semanal), comparativa, casos por estado, tablas Backlog, Backlog y Reporte general casos.
// El backlog son los casos abiertos y por repuesto del reporte; asignados, los registrados en el mes.
const HOJAS = [
  ["generales", "Indicadores generales"], ["anterior", "Indicadores mes anterior"], ["asistente", "Indicadores por asistente"],
  ["top", "Tablas Top 10"], ["comparativa", "Comparativa"], ["estado", "Casos por estado"], ["tablas", "Tablas Backlog"],
  ["backlog", "Backlog"], ["general", "Reporte general casos"], ["definicion", "Definición de indicadores"],
];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const nombreMes = (aaaamm) => (aaaamm ? `${MESES[Number(aaaamm.slice(5, 7)) - 1]} ${aaaamm.slice(0, 4)}` : "");
const pct = (v) => (v == null ? "" : `${N(v, Number.isInteger(v) ? 0 : 1)}%`);
const horas = (v) => (v == null ? "" : N(v, 2));
// Solucionado: verde cumple la meta (≥ 90 %), amarillo cerca (≥ 70 %), rojo lejos
const colorSol = (v) => (v == null ? undefined : v >= 90 ? "var(--g)" : v >= 70 ? "var(--y)" : "var(--r)");
// Aporte: de rojo (el menor) a verde (el mayor)
const colorAporte = (v, min, max) => (v == null || max === min ? undefined : `hsl(${Math.round(((v - min) / (max - min)) * 120)}, 62%, 38%)`);
const fechaHora = (v) => (v ? new Date(v).toLocaleString("es-CO", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Bogota" }) : "");
// "¿Repite?" como en el reporte semanal
const repite = (x) => (x.puestoAntes == null ? "Nuevo en el top" : `2.ª semana seguida · ${x.puestoAntes === x.puesto ? "mismo puesto" : x.puestoAntes > x.puesto ? `subió del puesto ${x.puestoAntes}` : `bajó del puesto ${x.puestoAntes}`}`);
const variacion = (a, b) => (a == null || b == null || !a ? "–" : `${b - a >= 0 ? "+" : ""}${N(((b - a) / a) * 100, 1)}%`);
const diaCorto = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString("es-CO", { day: "numeric", month: "short", timeZone: "UTC" }).replace(".", "");

// Columnas del reporte general de casos de la mesa de ayuda (las demás no salen del computador)
const COLUMNAS_BACKLOG = {
  "NUMERO DE CASO": "numero", "TIPO DE CASO": "tipo", "ESTADO": "estado", "ESPECIALISTA": "especialista",
  "FECHA REGISTRO": "fechaRegistro", "FECHA DE CIERRE": "fechaCierre", "FECHA REAL DE SOLUCION": "fechaSolucion",
  "COORDINADOR": "coordinador", "PROVEEDOR": "proveedor", "SERVICIOS": "servicio", "CUMPLE SLA": "cumpleSla",
};
const OPCIONALES_BACKLOG = ["TIPO DE CASO", "FECHA DE CIERRE", "FECHA REAL DE SOLUCION", "COORDINADOR", "PROVEEDOR", "SERVICIOS", "CUMPLE SLA"];

// Carga del reporte de casos (solo el gestor)
function CargarReporte({ alCargar }) {
  const [fechaCorte, setFechaCorte] = useState(hoy());
  const [estado, setEstado] = useState("");
  const [error, setError] = useState("");

  async function elegir(e) {
    const archivo = e.target.files?.[0];
    e.target.value = "";
    if (!archivo) return;
    setError("");
    setEstado(`Leyendo ${archivo.name}…`);
    try {
      const filas = await leerExcel(archivo, COLUMNAS_BACKLOG, { opcionales: OPCIONALES_BACKLOG, conHora: true });
      const r = await api("/backlog/cortes", { metodo: "POST", datos: { fecha: fechaCorte, archivo: archivo.name, filas } });
      setEstado(`Reporte del ${fecha(fechaCorte)} cargado: ${N(r.casos)} casos (${N(r.abiertos)} abiertos, ${N(r.porRepuesto)} por repuesto, ${N(r.cerrados)} cerrados)${r.sinCoordinador ? `; ${r.sinCoordinador} sin coordinador` : ""}.`);
      alCargar(fechaCorte);
    } catch (err) {
      setEstado("");
      setError(err.message || "No se pudo leer el archivo. ¿Es un .xlsx?");
    }
  }

  return (
    <section className="tarjeta formulario backlog-carga">
      <h2>Cargar reporte de casos</h2>
      <p className="suave">Suba el reporte general de casos de la mesa de ayuda (.xlsx o .csv). Si ya hay un reporte con la misma fecha, se reemplaza.</p>
      <div className="acciones filtros-conectividad">
        <label className="opcion">Fecha del reporte
          <input type="date" value={fechaCorte} max={hoy()} onChange={(e) => e.target.value && setFechaCorte(e.target.value)} />
        </label>
        <input type="file" accept=".xlsx,.csv" onChange={elegir} aria-label="Reporte de casos" />
      </div>
      {estado && <p className="texto-bien">{estado}</p>}
      {error && <p className="error">{error}</p>}
    </section>
  );
}

export default function Backlog() {
  const [params, setParams] = useSearchParams();
  const hoja = HOJAS.some(([k]) => k === params.get("hoja")) ? params.get("hoja") : "generales";
  const [dia, setDia] = useState(params.get("fecha") ?? "");
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  const [cargar, setCargar] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [recargar, setRecargar] = useState(0);
  const { usuario } = useSesion();

  useEffect(() => {
    setError("");
    api(`/backlog/resumen${dia ? `?fecha=${dia}` : ""}`).then(setD).catch((err) => setError(err.message));
  }, [dia, recargar]);

  const ir = (h) => setParams({ hoja: h, ...(dia ? { fecha: dia } : {}) });
  const mesAnt = d?.anterior ? nombreMes(new Date(Date.UTC(Number(d.mes.nombre.slice(0, 4)), Number(d.mes.nombre.slice(5, 7)) - 2, 1)).toISOString().slice(0, 7)) : "Mes anterior";

  async function exportar() {
    setExportando(true);
    try {
      const [bkl, gen] = await Promise.all([
        api(`/backlog/casos?fecha=${d.corte.fecha}&grupo=backlog&limite=5000`), api(`/backlog/casos?fecha=${d.corte.fecha}&grupo=mes&limite=5000`),
      ]);
      const ind = (f) => f;
      const colInd = [
        { titulo: "Coordinador", ancho: 20, valor: (f) => f.coordinador }, { titulo: "Asistente", ancho: 22, valor: (f) => f.asistente ?? "TOTAL" },
        { titulo: "Abiertos (NO incluye pendientes por repuesto)", ancho: 16, valor: (f) => f.abiertos }, { titulo: "Casos pendientes por repuesto", ancho: 14, valor: (f) => f.porRepuesto },
        { titulo: "Backlog", ancho: 10, valor: (f) => f.backlog }, { titulo: "Casos Asignados", ancho: 12, valor: (f) => f.asignados },
        { titulo: "Casos Cerrados", ancho: 12, valor: (f) => f.cerrados }, { titulo: "Tiempo de Cierre Promedio (horas)", ancho: 14, valor: (f) => f.horasCierre },
        { titulo: "Solucionado (%)", ancho: 12, valor: (f) => f.pctSolucion }, { titulo: "Aporte al total de solucionados (%)", ancho: 14, valor: (f) => f.aporte },
        { titulo: "Proveedor", ancho: 10, valor: (f) => f.proveedor },
      ];
      const colCaso = [
        { titulo: "Número de caso", ancho: 14, valor: (c) => c.numero }, { titulo: "Tipo de caso", ancho: 14, valor: (c) => c.tipo },
        { titulo: "Servicios", ancho: 18, valor: (c) => c.servicio }, { titulo: "Coordinador", ancho: 18, valor: (c) => c.coordinador },
        { titulo: "Especialista", ancho: 18, valor: (c) => c.especialista }, { titulo: "Proveedor", ancho: 10, valor: (c) => c.proveedor },
        { titulo: "Estado", ancho: 18, valor: (c) => c.estado }, { titulo: "Fecha Registro", ancho: 18, valor: (c) => fechaHora(c.fechaRegistro) },
        { titulo: "Fecha real de solución", ancho: 18, valor: (c) => fechaHora(c.fechaSolucion) }, { titulo: "Cumple SLA", ancho: 10, valor: (c) => (c.cumpleSla == null ? "" : c.cumpleSla ? "Sí" : "No") },
      ];
      await descargarExcel(`Casos ${N(Number(d.corte.fecha.slice(8)))} ${nombreMes(d.corte.fecha.slice(0, 7))}.xlsx`, [
        { nombre: "Indicadores generales", columnas: colInd, filas: [...ordenGenerales(d.mes.porAsistente).map(ind), { coordinador: "TOTAL", asistente: "", ...d.mes, aporte: 100, proveedor: "" }] },
        ...(d.anterior ? [{ nombre: "Indicadores mes anterior", columnas: colInd, filas: [...ordenGenerales(d.anterior.porAsistente), { coordinador: "TOTAL", asistente: "", ...d.anterior, aporte: 100, proveedor: "" }] }] : []),
        {
          nombre: "Indicadores por asistente", filas: d.porSemana,
          columnas: [{ titulo: "Coordinador", ancho: 18, valor: (f) => f.coordinador }, { titulo: "Asistente", ancho: 20, valor: (f) => f.asistente },
            ...d.semanas.flatMap((s, i) => [
              { titulo: `${s.nombre} · Asignados`, valor: (f) => f.semanas[i].asignados }, { titulo: `${s.nombre} · Cerrados`, valor: (f) => f.semanas[i].cerrados },
              { titulo: `${s.nombre} · Tiempo cierre`, valor: (f) => f.semanas[i].horasCierre }, { titulo: `${s.nombre} · Solucionado (%)`, valor: (f) => f.semanas[i].pctSolucion },
            ])],
        },
        {
          nombre: "TablasTop10", filas: d.topBacklog,
          columnas: [{ titulo: "Coordinador", ancho: 18, valor: (f) => f.coordinador }, { titulo: "Asistente", ancho: 20, valor: (f) => f.asistente }, { titulo: "Backlog", valor: (f) => f.backlog }, { titulo: "¿Repite?", ancho: 36, valor: repite }],
        },
        {
          nombre: "Top10 solucionados", filas: d.topSolucion,
          columnas: [{ titulo: "Coordinador", ancho: 18, valor: (f) => f.coordinador }, { titulo: "Asistente", ancho: 20, valor: (f) => f.asistente }, { titulo: "Casos Asignados", valor: (f) => f.asignados }, { titulo: "Solucionado (%)", valor: (f) => f.pctSolucion }, { titulo: "Aporte (%)", valor: (f) => f.aporte }, { titulo: "¿Repite?", ancho: 36, valor: repite }],
        },
        {
          nombre: "tablas Backlog", filas: d.backlogPorEstado.flatMap((k) => [{ nombre: k.coordinador, ...k }, ...k.asistentes.map((a) => ({ nombre: `   ${a.asistente}`, ...a }))]),
          columnas: [{ titulo: "Coordinador / asistente", ancho: 26, valor: (f) => f.nombre }, ...d.estados.map((e) => ({ titulo: e, valor: (f) => f.estados[e] ?? null })), { titulo: "Total general", valor: (f) => f.total }],
        },
        { nombre: "Backlog", columnas: colCaso, filas: bkl.casos },
        { nombre: "Reporte general casos", columnas: colCaso, filas: gen.casos },
      ]);
    } catch (err) {
      setError(`No se pudo exportar: ${err.message}`);
    } finally {
      setExportando(false);
    }
  }

  return (
    <>
      <Encabezado />
      <main className="contenido ancho modulo-backlog">
        <Link to="/" className="volver">← Inicio</Link>
        <div className="titulo-con-accion">
          <h1>Backlog</h1>
          <div className="acciones">
            {usuario.rol === "gestor" && <button type="button" className="secundario" onClick={() => setCargar((c) => !c)}>{cargar ? "Cerrar carga" : "⤒ Cargar reporte"}</button>}
            <button type="button" className="secundario" disabled={!d?.corte || exportando} onClick={exportar}>{exportando ? "Exportando…" : "⤓ Exportar Excel"}</button>
          </div>
        </div>
        {cargar && <CargarReporte alCargar={(f) => { setDia(f); setRecargar((n) => n + 1); }} />}

        {d?.fechas?.length > 0 && (
          <div className="backlog-corte">
            <span className="suave">Corte del día</span>
            <nav className="mt" aria-label="Reporte del día">
              {d.fechas.slice(0, 7).reverse().map((f) => (
                <button key={f} type="button" className={f === d.corte?.fecha ? "on" : ""} onClick={() => setDia(f)}>{diaCorto(f)}</button>
              ))}
              <label className="mt-fecha" title="Otro día">
                <input type="date" value={d.corte?.fecha ?? ""} min={d.fechas[d.fechas.length - 1]} max={d.fechas[0]} onChange={(e) => e.target.value && setDia(e.target.value)} aria-label="Fecha del reporte" />
              </label>
            </nav>
            {d.corte && <span className="suave">{N(d.corte.casos)} casos · {d.corte.archivo}</span>}
          </div>
        )}
        {error && <p className="error">{error}</p>}
        {!d ? !error && <p className="suave">Cargando…</p> : !d.corte ? (
          <section className="tarjeta"><p className="nota suave">Aún no hay reportes de casos. {usuario.rol === "gestor" ? "Use “Cargar reporte” para subir el primero." : "La gestora aún no ha cargado el reporte de la mesa de ayuda."}</p></section>
        ) : (
          <>
            <div className="hojas-libro" role="tablist">
              {HOJAS.map(([k, t]) => <button key={k} type="button" role="tab" aria-selected={hoja === k} className={hoja === k ? "on" : ""} onClick={() => ir(k)}>{t}</button>)}
            </div>
            <section className="tarjeta hoja-libro">
              {hoja === "generales" && <Indicadores ind={d.mes} titulo={nombreMes(d.mes.nombre)} nota={`Mes en curso, con el reporte del ${fecha(d.corte.fecha)}.`} />}
              {hoja === "anterior" && (d.anterior ? <Indicadores ind={d.anterior} titulo={mesAnt} nota={`Último reporte de ${mesAnt}.`} /> : <p className="nota suave">No hay reportes del mes anterior.</p>)}
              {hoja === "asistente" && <PorAsistente d={d} />}
              {hoja === "top" && <Top d={d} />}
              {hoja === "comparativa" && <Comparativa d={d} mesAnt={mesAnt} />}
              {hoja === "estado" && <PorEstado d={d} />}
              {hoja === "tablas" && <TablasBacklog d={d} />}
              {hoja === "backlog" && <ListaCasos fecha={d.corte.fecha} grupo="backlog" titulo="Backlog" nota="Casos abiertos y pendientes por repuesto en el reporte." />}
              {hoja === "general" && <ListaCasos fecha={d.corte.fecha} grupo="mes" titulo="Reporte general casos" nota={`Casos registrados en ${nombreMes(d.mes.nombre)}.`} />}
              {hoja === "definicion" && <Definicion />}
            </section>
          </>
        )}
      </main>
    </>
  );
}

// Orden del libro: por casos asignados, de mayor a menor
const ordenGenerales = (lista) => [...lista].sort((a, b) => b.asignados - a.asignados || b.backlog - a.backlog);

// Indicadores generales (y del mes anterior), como la hoja del libro de casos
function Indicadores({ ind, titulo, nota }) {
  const filas = ordenGenerales(ind.porAsistente);
  const ap = filas.map((f) => f.aporte ?? 0);
  const [min, max] = [Math.min(...ap), Math.max(...ap)];
  return (
    <>
      <h2 className="hoja-titulo">Indicadores generales · {titulo}</h2>
      <div className="tabla-contenedor"><table className="tabla tabla-libro">
        <thead>
          <tr className="grupo"><th colSpan={2} /><th colSpan={3}>Backlog</th><th colSpan={6}>{titulo}</th></tr>
          <tr><th>Coordinador</th><th>Asistente</th><th>Abiertos<small>(no incluye pendientes por repuesto)</small></th><th>Pendientes por repuesto<small>y solicitud de compras</small></th><th>Backlog</th>
            <th>Casos asignados</th><th>Casos cerrados</th><th>Tiempo de cierre promedio (horas)</th><th>Solucionado</th><th>Aporte al total de solucionados</th><th>Proveedor</th></tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.coordinador + f.asistente}>
              <td>{f.coordinador}</td><td>{f.asistente}</td><td>{N(f.abiertos)}</td><td>{N(f.porRepuesto)}</td><td><strong>{N(f.backlog)}</strong></td>
              <td>{N(f.asignados)}</td><td>{N(f.cerrados)}</td><td>{horas(f.horasCierre)}</td>
              <td style={{ color: colorSol(f.pctSolucion), fontWeight: 700 }}>{pct(f.pctSolucion)}</td>
              <td style={{ color: colorAporte(f.aporte, min, max), fontWeight: 600 }}>{f.aporte == null ? "" : `${N(f.aporte, 1)}%`}</td><td>{f.proveedor}</td>
            </tr>
          ))}
          <tr className="t"><td>TOTAL</td><td /><td>{N(ind.abiertos)}</td><td>{N(ind.porRepuesto)}</td><td>{N(ind.backlog)}</td><td>{N(ind.asignados)}</td><td>{N(ind.cerrados)}</td><td>{horas(ind.horasCierre)}</td><td style={{ color: colorSol(ind.pctSolucion) }}>{pct(ind.pctSolucion)}</td><td>100%</td><td /></tr>
        </tbody>
      </table></div>
      <p className="nt0">{nota} Solucionado: verde cumple la meta (≥ 90 %), amarillo cerca, rojo lejos. Aporte: verde el mayor, rojo el menor.</p>
    </>
  );
}

// Indicadores por asistente: semanas del mes (1-7, 8-14, 15-21, 22-28, 29-fin) y total del mes
function PorAsistente({ d }) {
  const total = new Map(d.mes.porAsistente.map((a) => [a.asistente, a]));
  return (
    <>
      <h2 className="hoja-titulo">Indicadores por asistente · {nombreMes(d.mes.nombre)}</h2>
      <div className="tabla-contenedor"><table className="tabla tabla-libro tabla-semanas">
        <thead>
          <tr className="grupo"><th colSpan={2} />{d.semanas.map((s) => <th key={s.nombre} colSpan={4}>{s.nombre.replace("Semana", "semana")}</th>)}<th colSpan={4}>Total mes</th></tr>
          <tr><th>Coordinador</th><th>Asistente</th>{[...d.semanas, { nombre: "total" }].map((s) => ["Asignados", "Cerrados", "Cierre prom.", "Solucionado"].map((t) => <th key={s.nombre + t}>{t}</th>))}</tr>
        </thead>
        <tbody>
          {d.porSemana.map((f) => {
            const t = total.get(f.asistente) ?? {};
            return (
              <tr key={f.asistente}><td>{f.coordinador}</td><td>{f.asistente}</td>
                {[...f.semanas, { asignados: t.asignados, cerrados: t.cerrados, horasCierre: t.horasCierre, pctSolucion: t.pctSolucion }].map((s, i) => [
                  <td key={`a${i}`} className={i % 2 ? "" : "par"}>{N(s.asignados ?? 0)}</td>, <td key={`c${i}`} className={i % 2 ? "" : "par"}>{N(s.cerrados ?? 0)}</td>,
                  <td key={`h${i}`} className={i % 2 ? "" : "par"}>{horas(s.horasCierre)}</td>,
                  <td key={`p${i}`} className={i % 2 ? "" : "par"} style={{ color: colorSol(s.pctSolucion), fontWeight: 600 }}>{s.asignados ? pct(s.pctSolucion) : ""}</td>,
                ])}
              </tr>
            );
          })}
        </tbody>
      </table></div>
    </>
  );
}

// Tablas Top 10 (reporte semanal): mal manejo en backlog, más solucionados y backlog nacional
function Top({ d }) {
  const ap = d.topSolucion.map((x) => x.aporte ?? 0);
  const [min, max] = [Math.min(...ap), Math.max(...ap)];
  const nac = d.backlogNacional;
  const tA = nac.reduce((s, x) => s + (x.anterior ?? 0), 0), tC = nac.reduce((s, x) => s + x.actual, 0);
  const ant = d.semanaAnterior ? fecha(d.semanaAnterior.fecha) : null;
  return (
    <>
      <h2 className="hoja-titulo">Reporte semanal de casos · corte del {fecha(d.corte.fecha)}</h2>
      <p className="nt0">{ant ? `Comparado con el reporte del ${ant} (semana anterior).` : "No hay reporte de la semana anterior para comparar."}</p>
      <h3 className="tabla-titulo">Top 10 mal manejo en backlog</h3>
      <div className="tabla-contenedor"><table className="tabla tabla-libro">
        <thead><tr><th>Coordinador</th><th>Asistente</th><th>Backlog</th><th>¿Repite? (comparado con la semana anterior)</th></tr></thead>
        <tbody>{d.topBacklog.map((x) => <tr key={x.asistente}><td>{x.coordinador}</td><td>{x.asistente}</td><td><strong>{N(x.backlog)}</strong></td><td className={x.puestoAntes ? "repite" : ""}>{repite(x)}</td></tr>)}</tbody>
      </table></div>

      <h3 className="tabla-titulo">Top 10 asistentes con más casos solucionados de {nombreMes(d.mes.nombre).split(" ")[0]}</h3>
      <div className="tabla-contenedor"><table className="tabla tabla-libro">
        <thead><tr><th>Coordinador</th><th>Asistente</th><th>Casos asignados</th><th>Solucionado</th><th>Aporte al total de solucionados</th><th>Comparado con la semana anterior</th></tr></thead>
        <tbody>{d.topSolucion.map((x) => (
          <tr key={x.asistente}><td>{x.coordinador}</td><td>{x.asistente}</td><td>{N(x.asignados)}</td>
            <td style={{ color: colorSol(x.pctSolucion), fontWeight: 700 }}>{pct(x.pctSolucion)}</td>
            <td style={{ color: colorAporte(x.aporte, min, max), fontWeight: 600 }}>{N(x.aporte, 1)}%</td><td>{repite(x)}</td></tr>
        ))}</tbody>
      </table></div>
      <p className="nt0">Solucionado: verde cumple la meta, amarillo cerca, rojo lejos. Aporte: verde el mayor, rojo el menor.</p>

      <h3 className="tabla-titulo">Backlog nacional</h3>
      <div className="tabla-contenedor"><table className="tabla tabla-libro tabla-corta">
        <thead><tr><th>Coordinador</th><th>Semana anterior</th><th>Semana actual</th><th>Diferencia</th></tr></thead>
        <tbody>
          {nac.map((x) => { const df = x.anterior == null ? null : x.anterior - x.actual; return (
            <tr key={x.coordinador}><td>{x.coordinador}</td><td>{x.anterior == null ? "–" : N(x.anterior)}</td><td>{N(x.actual)}</td><td style={{ color: df == null || df === 0 ? undefined : df > 0 ? "var(--g)" : "var(--r)", fontWeight: 700 }}>{df == null ? "–" : N(df)}</td></tr>
          ); })}
          <tr className="t"><td>TOTAL</td><td>{ant ? N(tA) : "–"}</td><td>{N(tC)}</td><td style={{ color: ant ? (tA - tC > 0 ? "var(--g)" : tA - tC < 0 ? "var(--r)" : undefined) : undefined }}>{ant ? N(tA - tC) : "–"}</td></tr>
        </tbody>
      </table></div>
      <p className="nt0">Diferencia = semana anterior − actual (verde: bajó). Abiertos del backlog (sin pendientes por repuesto).</p>
    </>
  );
}

// Comparativa: resumen general del mes vs. el anterior, desempeño por equipo y top 10 del mes
const EQUIPOS = [["Tercerizado (ISIT y XDC)", ["ISIT", "XDC"]], ["Equipo D1 (propios)", ["D1"]], ["WMS", ["WMS"]]];
function Comparativa({ d, mesAnt }) {
  const m = d.mes, a = d.anterior ?? {};
  const actual = nombreMes(m.nombre);
  const filas = [
    ["Casos abiertos (NO incluye pendientes por repuesto)", a.abiertos, m.abiertos], ["Casos pendientes por repuesto", a.porRepuesto, m.porRepuesto],
    ["Casos asignados", a.asignados, m.asignados], ["Casos cerrados", a.cerrados, m.cerrados], ["Tiempo de cierre promedio (h)", a.horasCierre, m.horasCierre, 1],
    ["% Solucionados", a.pctSolucion, m.pctSolucion, "%"], ["% Cumplimiento de SLA", a.cumpleSla, m.cumpleSla, "%"], ["Casos reabiertos", a.reabiertos, m.reabiertos],
  ];
  const fmt = (v, u) => (v == null ? "–" : u === "%" ? pct(v) : N(v, u === 1 ? 1 : 0));
  const equipo = (ind, provs) => {
    const xs = (ind?.porAsistente ?? []).filter((x) => provs.includes(x.proveedor));
    const asig = xs.reduce((s, x) => s + x.asignados, 0), cerr = xs.reduce((s, x) => s + x.cerrados, 0);
    return { asig, pct: asig ? Math.round((cerr / asig) * 1000) / 10 : null };
  };
  const top = [...m.porAsistente].filter((x) => x.cerrados > 0).sort((x, y) => y.cerrados - x.cerrados).slice(0, 10);
  return (
    <>
      <h2 className="hoja-titulo">Resumen general {mesAnt.split(" ")[0]} vs. {actual.split(" ")[0]} · en curso, al {fecha(d.corte.fecha)}</h2>
      <div className="comparativa-libro">
        <div>
          <h3 className="tabla-titulo">Resumen general</h3>
          <div className="tabla-contenedor"><table className="tabla tabla-libro">
            <thead><tr><th>Métrica</th><th>{mesAnt.split(" ")[0]}</th><th>{actual.split(" ")[0]}</th><th>Var. %</th></tr></thead>
            <tbody>{filas.map(([t, x, y, u]) => <tr key={t}><td>{t}</td><td>{fmt(x, u)}</td><td><strong>{fmt(y, u)}</strong></td><td>{variacion(x, y)}</td></tr>)}</tbody>
          </table></div>
          <h3 className="tabla-titulo">Desempeño por equipo</h3>
          <div className="tabla-contenedor"><table className="tabla tabla-libro">
            <thead><tr><th>Tipo de equipo</th><th>Casos {mesAnt.split(" ")[0]}</th><th>Casos {actual.split(" ")[0]}</th><th>Var. %</th><th>% Solución {mesAnt.split(" ")[0]}</th><th>% Solución {actual.split(" ")[0]}</th><th>Var. pp</th></tr></thead>
            <tbody>
              {[...EQUIPOS, ["Total general", ["D1", "XDC", "ISIT", "WMS", null]]].map(([t, provs]) => {
                const x = equipo(d.anterior, provs), y = equipo(m, provs);
                return (
                  <tr key={t} className={t === "Total general" ? "t" : undefined}><td>{t}</td><td>{d.anterior ? N(x.asig) : "–"}</td><td>{N(y.asig)}</td><td>{d.anterior ? variacion(x.asig, y.asig) : "–"}</td>
                    <td>{pct(x.pct) || "–"}</td><td style={{ color: colorSol(y.pct), fontWeight: 700 }}>{pct(y.pct) || "–"}</td>
                    <td>{x.pct == null || y.pct == null ? "" : `${y.pct - x.pct >= 0 ? "+" : ""}${N(y.pct - x.pct, 1)} pp`}</td></tr>
                );
              })}
            </tbody>
          </table></div>
        </div>
        <div>
          <h3 className="tabla-titulo">Top 10 asistentes con más casos solucionados de {actual.split(" ")[0]}</h3>
          <div className="tabla-contenedor"><table className="tabla tabla-libro">
            <thead><tr><th>Coordinador</th><th>Asistente</th><th>Casos asignados</th><th>Solucionado</th><th>Aporte</th></tr></thead>
            <tbody>{top.map((x) => <tr key={x.asistente}><td>{x.coordinador}</td><td>{x.asistente}</td><td>{N(x.asignados)}</td><td style={{ color: colorSol(x.pctSolucion), fontWeight: 700 }}>{pct(x.pctSolucion)}</td><td>{N(x.aporte, 1)}%</td></tr>)}</tbody>
          </table></div>
        </div>
      </div>
      <p className="nt0">El mes en curso va hasta el {fecha(d.corte.fecha)}; el anterior es el último reporte de ese mes.</p>
    </>
  );
}

// Casos por estado (como la hoja "Casos estado Registrado", con el estado a elegir)
function PorEstado({ d }) {
  const [estado, setEstado] = useState(d.estados.includes("Registrado") ? "Registrado" : d.estados[0]);
  const filas = d.backlogPorEstado.flatMap((k) => k.asistentes.map((a) => ({ coordinador: k.coordinador, asistente: a.asistente, n: a.estados[estado] ?? 0 })))
    .filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  return (
    <>
      <div className="titulo-con-accion">
        <h2 className="hoja-titulo">Casos en estado {estado}</h2>
        <label className="opcion">Estado
          <select value={estado} onChange={(e) => setEstado(e.target.value)}>{d.estados.map((e) => <option key={e}>{e}</option>)}</select>
        </label>
      </div>
      <div className="tabla-contenedor"><table className="tabla tabla-libro tabla-corta">
        <thead><tr><th>Coordinador</th><th>Asistente</th><th>Casos en {estado}</th></tr></thead>
        <tbody>
          {filas.map((x) => <tr key={x.asistente}><td>{x.coordinador}</td><td>{x.asistente}</td><td><strong>{N(x.n)}</strong></td></tr>)}
          <tr className="t"><td>Total general</td><td /><td>{N(filas.reduce((s, x) => s + x.n, 0))}</td></tr>
        </tbody>
      </table></div>
    </>
  );
}

// Tablas Backlog: por coordinador y asistente (estado) y por asistente y mes de registro
function TablasBacklog({ d }) {
  const tot = Object.fromEntries(d.estados.map((e) => [e, d.backlogPorEstado.reduce((s, k) => s + (k.estados[e] ?? 0), 0)]));
  const meses = d.mesesRegistro;
  const totMes = Object.fromEntries(meses.map((m) => [m, d.porMesRegistro.reduce((s, f) => s + (f.meses[m] ?? 0), 0)]));
  const corto = (m) => `${MESES[Number(m.slice(5, 7)) - 1].slice(0, 3)} ${m.slice(0, 4)}`;
  return (
    <>
      <h3 className="tabla-titulo">Backlog por coordinador y asistente (estado)</h3>
      <div className="tabla-contenedor"><table className="tabla tabla-libro">
        <thead><tr><th>Coordinador / asistente</th>{d.estados.map((e) => <th key={e}>{e}</th>)}<th>Total general</th></tr></thead>
        <tbody>
          {d.backlogPorEstado.map((k) => [
            <tr key={k.coordinador} className="fila-grupo"><td>{k.coordinador}</td>{d.estados.map((e) => <td key={e}>{k.estados[e] ? N(k.estados[e]) : ""}</td>)}<td>{N(k.total)}</td></tr>,
            ...k.asistentes.map((x) => <tr key={k.coordinador + x.asistente} className="fila-hija"><td>{x.asistente}</td>{d.estados.map((e) => <td key={e}>{x.estados[e] ?? ""}</td>)}<td>{N(x.total)}</td></tr>),
          ])}
          <tr className="t"><td>Total general</td>{d.estados.map((e) => <td key={e}>{N(tot[e])}</td>)}<td>{N(d.backlogPorEstado.reduce((s, k) => s + k.total, 0))}</td></tr>
        </tbody>
      </table></div>

      <h3 className="tabla-titulo">Backlog por asistente y mes de registro</h3>
      <div className="tabla-contenedor"><table className="tabla tabla-libro tabla-corta">
        <thead><tr><th>Asistente</th>{meses.map((m) => <th key={m}>{corto(m)}</th>)}<th>Total general</th></tr></thead>
        <tbody>
          {d.porMesRegistro.map((f) => <tr key={f.asistente}><td>{f.asistente}</td>{meses.map((m) => <td key={m}>{f.meses[m] ?? ""}</td>)}<td><strong>{N(f.total)}</strong></td></tr>)}
          <tr className="t"><td>Total general</td>{meses.map((m) => <td key={m}>{N(totMes[m])}</td>)}<td>{N(d.porMesRegistro.reduce((s, f) => s + f.total, 0))}</td></tr>
        </tbody>
      </table></div>
    </>
  );
}

// Hojas Backlog y Reporte general casos: el listado de casos, con búsqueda
function ListaCasos({ fecha: dia, grupo, titulo, nota }) {
  const [q, setQ] = useState("");
  const [r, setR] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const t = setTimeout(() => {
      setR(null);
      api(`/backlog/casos?fecha=${dia}&grupo=${grupo}&q=${encodeURIComponent(q)}&limite=500`).then(setR).catch((err) => setError(err.message));
    }, 250);
    return () => clearTimeout(t);
  }, [dia, grupo, q]);
  return (
    <>
      <div className="titulo-con-accion">
        <h2 className="hoja-titulo">{titulo}</h2>
        <input type="search" placeholder="Número, asistente, coordinador, estado…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar casos" />
      </div>
      {error && <p className="error">{error}</p>}
      {!r ? <p className="suave">Cargando…</p> : (
        <>
          <div className="tabla-contenedor tabla-alta"><table className="tabla tabla-libro">
            <thead><tr><th>Tipo de caso</th><th>Número de caso</th><th>Servicios</th><th>Coordinador</th><th>Especialista</th><th>Estado</th><th>Fecha Registro</th><th>Fecha real de solución</th><th>Cumple SLA</th><th>Proveedor</th></tr></thead>
            <tbody>{r.casos.map((c) => (
              <tr key={c.numero}><td>{c.tipo ?? ""}</td><td><strong>{c.numero}</strong></td><td>{c.servicio ?? ""}</td><td>{c.coordinador ?? ""}</td><td>{c.especialista}</td><td>{c.estado}</td>
                <td>{fechaHora(c.fechaRegistro)}</td><td>{fechaHora(c.fechaSolucion)}</td><td>{c.cumpleSla == null ? "" : c.cumpleSla ? "Sí" : "No"}</td><td>{c.proveedor ?? ""}</td></tr>
            ))}</tbody>
          </table></div>
          <p className="nt0">{nota} {r.total > r.casos.length ? `Se muestran ${N(r.casos.length)} de ${N(r.total)}; el Excel los trae todos.` : `${N(r.total)} casos.`}</p>
        </>
      )}
    </>
  );
}

function Definicion() {
  return (
    <>
      <h2 className="hoja-titulo">Definición de indicadores</h2>
      <div className="tabla-contenedor"><table className="tabla tabla-libro">
        <thead><tr><th>Proceso</th><th>Indicador</th><th>Fórmula</th><th>Meta</th><th>Frecuencia</th><th>Responsable</th><th>Fuente de información</th></tr></thead>
        <tbody>
          <tr><td>Gestión de Incidentes</td><td>Casos Cerrados vs. Casos Asignados</td><td>(Casos Cerrados / Casos Asignados) × 100</td><td>≥ 90 %</td><td>Semanal, con el corte del último día de la semana</td><td>Gestor de operaciones y servicios</td><td>Mesa de ayuda</td></tr>
          <tr><td>Gestión del Tiempo</td><td>Tiempo Promedio de Cierre</td><td>Tiempo total de resolución / Casos resueltos</td><td>Por revisar</td><td>Semanal, con el corte del último día de la semana</td><td>Gestor de operaciones y servicios</td><td>Mesa de ayuda</td></tr>
          <tr><td>Gestión del Backlog</td><td>Backlog</td><td>Casos abiertos + pendientes por repuesto del corte</td><td>Que baje semana a semana</td><td>Diaria</td><td>Gestor de operaciones y servicios</td><td>Mesa de ayuda</td></tr>
        </tbody>
      </table></div>
    </>
  );
}
