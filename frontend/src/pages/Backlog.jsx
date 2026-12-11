import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api.js";
import { fecha, hoy } from "../formato.js";
import { descargarExcel, leerExcel } from "../lib/excel.js";
import { useSesion } from "../sesion.jsx";
import Encabezado from "../components/Encabezado.jsx";
import { Anillo, BarraDato, Barras, BarrasComparadas, Chip, Cifras, N, P, Tarjeta, semaforo } from "../components/GraficasInforme.jsx";

// CU13 Backlog de la mesa de ayuda (RF18): el gestor sube cada día el reporte general de casos y ITOM arma
// las mismas vistas del libro de casos: indicadores generales por coordinador y asistente, backlog por estado,
// top 10, casos por día, indicadores por semana y la comparativa con el mes anterior.
// El backlog es el de los casos abiertos y por repuesto del reporte; asignados, los registrados en el mes.
const VISTAS = [
  ["generales", "Indicadores generales"], ["estado", "Backlog por estado"], ["top", "Top 10"],
  ["dia", "Casos por día"], ["semana", "Por semana"], ["comparativa", "Comparativa"], ["casos", "Casos"],
];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const nombreMes = (aaaamm) => (aaaamm ? `${MESES[Number(aaaamm.slice(5, 7)) - 1]} ${aaaamm.slice(0, 4)}` : "");
const dif = (a, b) => (a == null || b == null ? null : Math.round((a - b) * 10) / 10);
const horas = (v) => (v == null ? "–" : `${N(v, 1)} h`);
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
  const vista = VISTAS.some(([k]) => k === params.get("vista")) ? params.get("vista") : "generales";
  const [dia, setDia] = useState(params.get("fecha") ?? "");
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  const [cargar, setCargar] = useState(false);
  const [recargar, setRecargar] = useState(0);
  const { usuario } = useSesion();

  useEffect(() => {
    setError("");
    api(`/backlog/resumen${dia ? `?fecha=${dia}` : ""}`).then(setD).catch((err) => setError(err.message));
  }, [dia, recargar]);

  const ir = (v) => setParams({ vista: v, ...(dia ? { fecha: dia } : {}) });
  const m = d?.mes, a = d?.anterior;
  const mesAnt = a ? nombreMes(new Date(Date.UTC(Number(m.nombre.slice(0, 4)), Number(m.nombre.slice(5, 7)) - 2, 1)).toISOString().slice(0, 7)) : "mes anterior";

  async function exportar() {
    const filas = m.porAsistente;
    await descargarExcel(`backlog-${d.corte.fecha}.xlsx`, [
      {
        nombre: "Indicadores generales", filas,
        columnas: [
          { titulo: "Coordinador", ancho: 18, valor: (f) => f.coordinador }, { titulo: "Asistente", ancho: 18, valor: (f) => f.asistente },
          { titulo: "Proveedor", ancho: 10, valor: (f) => f.proveedor }, { titulo: "Abiertos", valor: (f) => f.abiertos },
          { titulo: "Repuesto", valor: (f) => f.porRepuesto }, { titulo: "Backlog", valor: (f) => f.backlog },
          { titulo: "Asignados", valor: (f) => f.asignados }, { titulo: "Cerrados", valor: (f) => f.cerrados },
          { titulo: "Horas cierre", valor: (f) => f.horasCierre }, { titulo: "% solucionado", valor: (f) => f.pctSolucion },
          { titulo: "% aporte", valor: (f) => f.aporte },
        ],
      },
      {
        nombre: "Casos por día", filas: d.porDia,
        columnas: [{ titulo: "Asistente", ancho: 18, valor: (f) => f.asistente }, ...d.dias.map((x) => ({ titulo: diaCorto(x), ancho: 8, valor: (f) => f.dias[x] ?? 0 })), { titulo: "Total", valor: (f) => f.total }],
      },
    ]);
  }

  return (
    <>
      <Encabezado />
      <main className="contenido ancho portal-informes">
        <Link to="/" className="volver">← Inicio</Link>
        <div className="titulo-con-accion">
          <h1>Backlog de la mesa de ayuda</h1>
          <div className="acciones">
            {usuario.rol === "gestor" && <button type="button" className="secundario" onClick={() => setCargar((c) => !c)}>{cargar ? "Cerrar carga" : "⤒ Cargar reporte"}</button>}
            <button type="button" className="secundario" disabled={!d?.corte} onClick={exportar}>⤓ Excel</button>
          </div>
        </div>
        {cargar && <CargarReporte alCargar={(f) => { setDia(f); setRecargar((n) => n + 1); }} />}

        {d?.fechas?.length > 0 && (
          <nav className="mt" aria-label="Reporte del día">
            {d.fechas.slice(0, 8).reverse().map((f) => (
              <button key={f} type="button" className={f === d.corte?.fecha ? "on" : ""} onClick={() => setDia(f)}>{diaCorto(f)}</button>
            ))}
            <label className="mt-fecha" title="Otro día">
              <input type="date" value={d.corte?.fecha ?? ""} min={d.fechas[d.fechas.length - 1]} max={d.fechas[0]} onChange={(e) => e.target.value && setDia(e.target.value)} aria-label="Fecha del reporte" />
            </label>
          </nav>
        )}
        {error && <p className="error">{error}</p>}
        {!d ? !error && <p className="suave">Cargando…</p> : !d.corte ? (
          <p className="pend"><b>Aún no hay reportes de casos</b>{usuario.rol === "gestor" ? "Use “Cargar reporte” para subir el primero." : "La gestora aún no ha cargado el reporte de la mesa de ayuda."}</p>
        ) : (
          <article className="informe">
            <header className="informe-cabecera">
              <h1>Casos {nombreMes(m.nombre)}<small>Reporte del {fecha(d.corte.fecha)}</small></h1>
              <div className="per">{N(d.corte.casos)} casos en el reporte<br /><span className="suave">{d.corte.archivo}</span></div>
            </header>
            <div className="top">
              <p><b>Resumen</b>Al {fecha(d.corte.fecha)} el backlog es de {N(m.backlog)} casos ({N(m.porRepuesto)} por repuesto). En {nombreMes(m.nombre)} se han asignado {N(m.asignados)} casos y se solucionaron {N(m.cerrados)} ({P(m.pctSolucion)}; meta ≥ 90 %).</p>
              <Tarjeta titulo="Backlog" fondo="naranja" valor={N(m.backlog)} texto="Casos pendientes" valor2={N(m.porRepuesto)} texto2="Pendientes por repuesto" anterior={mesAnt}
                variaciones={[{ v: dif(m.backlog, a?.backlog), mejor: -1, texto: "casos" }]} />
              <Tarjeta titulo="Productividad" fondo="azul" valor={N(m.cerrados)} texto={`Solucionados de ${N(m.asignados)} asignados`} valor2={P(m.pctSolucion)} texto2="% de solución · meta ≥ 90 %" color2={semaforo(m.pctSolucion)} anterior={mesAnt}
                variaciones={[{ v: dif(m.pctSolucion, a?.pctSolucion), unidad: " pp", d: 1, texto: "solución" }]} />
              <Tarjeta titulo="Tiempo de cierre" fondo="morado" valor={horas(m.horasCierre)} texto="Promedio de cierre" valor2={P(m.cumpleSla)} texto2="Cumplimiento de SLA" anterior={mesAnt}
                variaciones={[{ v: dif(m.horasCierre, a?.horasCierre), mejor: -1, unidad: " h", d: 1, texto: "cierre" }]} />
            </div>

            <div className="pestanas backlog-vistas">
              {VISTAS.map(([k, t]) => <button key={k} type="button" className={`enlace pestana${vista === k ? " activa" : ""}`} onClick={() => ir(k)}>{t}</button>)}
            </div>
            {vista === "generales" && <Generales m={m} />}
            {vista === "estado" && <PorEstado d={d} />}
            {vista === "top" && <Top d={d} />}
            {vista === "dia" && <PorDia d={d} />}
            {vista === "semana" && <PorSemana d={d} />}
            {vista === "comparativa" && <Comparativa d={d} mesAnt={mesAnt} />}
            {vista === "casos" && <Casos fecha={d.corte.fecha} />}
          </article>
        )}
      </main>
    </>
  );
}

const Seccion = ({ titulo, children }) => <section className="seccion-informe"><h2>{titulo}</h2>{children}</section>;

// Indicadores generales: coordinador > asistente, como la hoja del libro de casos
function Generales({ m }) {
  const coord = m.porCoordinador;
  const fila = (f, clase) => (
    <>
      <td>{N(f.abiertos)}</td><td>{N(f.porRepuesto)}</td><td><strong>{N(f.backlog)}</strong></td><td>{N(f.asignados)}</td><td>{N(f.cerrados)}</td>
      <td>{horas(f.horasCierre)}</td><td style={{ color: semaforo(f.pctSolucion), fontWeight: 700 }}>{P(f.pctSolucion)}</td><td className={clase}>{f.aporte == null ? "–" : `${N(f.aporte, 1)}%`}</td>
    </>
  );
  return (
    <>
      <Cifras items={[[N(coord.length), "Coordinadores"], [N(m.porAsistente.length), "Asistentes"], [N(m.abiertos), "Abiertos"], [N(m.porRepuesto), "Por repuesto"], [N(m.asignados), "Asignados en el mes"], [N(m.cerrados), "Cerrados"]]} />
      <Seccion titulo="Indicadores generales por coordinador y asistente">
        <div className="tabla-contenedor"><table className="tabla tabla-backlog">
          <thead><tr><th>Coordinador / asistente</th><th>Proveedor</th><th>Abiertos</th><th>Repuesto</th><th>Backlog</th><th>Asignados</th><th>Cerrados</th><th>Horas cierre</th><th>% solucionado</th><th>Aporte</th></tr></thead>
          <tbody>
            {coord.map((c) => (
              <FilasCoordinador key={c.coordinador} c={c} asistentes={m.porAsistente.filter((x) => x.coordinador === c.coordinador)} fila={fila} />
            ))}
            <tr className="t"><td>Total</td><td /><td>{N(m.abiertos)}</td><td>{N(m.porRepuesto)}</td><td>{N(m.backlog)}</td><td>{N(m.asignados)}</td><td>{N(m.cerrados)}</td><td>{horas(m.horasCierre)}</td><td>{P(m.pctSolucion)}</td><td>100%</td></tr>
          </tbody>
        </table></div>
        <p className="nt0">Backlog: casos abiertos y por repuesto del reporte · asignados: registrados en el mes · cerrados: asignados ya solucionados o cerrados · los cancelados no cuentan.</p>
      </Seccion>
    </>
  );
}

function FilasCoordinador({ c, asistentes, fila }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <tr className="fila-grupo" onClick={() => setAbierto(!abierto)}>
        <td><strong>{abierto ? "▾" : "▸"} {c.coordinador}</strong> <span className="suave">· {asistentes.length} asistentes</span></td><td />{fila(c)}
      </tr>
      {abierto && asistentes.map((x) => <tr key={x.asistente} className="fila-hija"><td>{x.asistente}</td><td>{x.proveedor ?? "–"}</td>{fila(x)}</tr>)}
    </>
  );
}

// Backlog por estado (matriz coordinador > asistente × estado)
function PorEstado({ d }) {
  const tot = Object.fromEntries(d.estados.map((e) => [e, d.backlogPorEstado.reduce((s, k) => s + (k.estados[e] ?? 0), 0)]));
  const total = d.backlogPorEstado.reduce((s, k) => s + k.total, 0);
  return (
    <>
      <Seccion titulo="Backlog por estado">
        <div className="bnw">
          <div><h3>Participación por coordinador</h3><Anillo filas={d.backlogPorEstado.map((k) => [k.coordinador, k.total])} /></div>
          <div><h3>Casos por estado</h3><Barras filas={d.estados.map((e) => [e, tot[e]]).sort((x, y) => y[1] - x[1])} color="#e08a2b" /></div>
        </div>
      </Seccion>
      <Seccion titulo="Matriz de estados">
        <div className="tabla-contenedor"><table className="tabla tabla-backlog">
          <thead><tr><th>Coordinador / asistente</th>{d.estados.map((e) => <th key={e}>{e}</th>)}<th>Total</th></tr></thead>
          <tbody>
            {d.backlogPorEstado.map((k) => <MatrizCoordinador key={k.coordinador} k={k} estados={d.estados} />)}
            <tr className="t"><td>Total</td>{d.estados.map((e) => <td key={e}>{N(tot[e])}</td>)}<td>{N(total)}</td></tr>
          </tbody>
        </table></div>
      </Seccion>
    </>
  );
}

function MatrizCoordinador({ k, estados }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <tr className="fila-grupo" onClick={() => setAbierto(!abierto)}>
        <td><strong>{abierto ? "▾" : "▸"} {k.coordinador}</strong></td>{estados.map((e) => <td key={e}>{N(k.estados[e] ?? 0)}</td>)}<td><strong>{N(k.total)}</strong></td>
      </tr>
      {abierto && k.asistentes.map((x) => (
        <tr key={x.asistente} className="fila-hija"><td>{x.asistente}</td>{estados.map((e) => <td key={e}>{x.estados[e] ?? ""}</td>)}<td>{N(x.total)}</td></tr>
      ))}
    </>
  );
}

// Top 10: mal manejo en backlog (¿repite frente a la semana anterior?) y top de solucionados
function Top({ d }) {
  const maxB = d.topBacklog[0]?.backlog, maxS = d.topSolucion[0]?.cerrados;
  return (
    <div className="zs1">
      <Seccion titulo="Top 10 · Mal manejo en backlog">
        <div className="tabla-contenedor"><table className="tabla tm">
          <thead><tr><th>#</th><th>Coordinador</th><th>Asistente</th><th>Backlog</th><th>¿Repite?</th></tr></thead>
          <tbody>{d.topBacklog.map((x) => (
            <tr key={x.asistente}><td>{x.puesto}</td><td>{x.coordinador}</td><td>{x.asistente}</td>
              <td><BarraDato v={x.backlog} max={maxB} color="var(--r)" texto={N(x.backlog)} /></td>
              <td>{x.puestoAntes ? <span className="chip" style={{ color: "var(--r)" }}>Sí · era #{x.puestoAntes}</span> : <span className="chip" style={{ color: "var(--mu)" }}>No</span>}</td></tr>
          ))}</tbody>
        </table></div>
        <p className="nt0">¿Repite? compara con el top del reporte de hace una semana.</p>
      </Seccion>
      <Seccion titulo="Top 10 · Casos solucionados">
        <div className="tabla-contenedor"><table className="tabla ta">
          <thead><tr><th>Coordinador</th><th>Asistente</th><th>Asignados</th><th>Solucionados</th><th>% solución</th><th>Aporte</th></tr></thead>
          <tbody>{d.topSolucion.map((x) => (
            <tr key={x.asistente}><td>{x.coordinador}</td><td>{x.asistente}</td><td>{N(x.asignados)}</td><td>{N(x.cerrados)}</td>
              <td style={{ color: semaforo(x.pctSolucion), fontWeight: 700 }}>{P(x.pctSolucion)}</td>
              <td><BarraDato v={x.cerrados} max={maxS} color="var(--g)" texto={`${N(x.aporte, 1)}%`} /></td></tr>
          ))}</tbody>
        </table></div>
      </Seccion>
    </div>
  );
}

// Casos asignados por asistente y día del mes
function PorDia({ d }) {
  const tot = Object.fromEntries(d.dias.map((x) => [x, d.porDia.reduce((s, f) => s + (f.dias[x] ?? 0), 0)]));
  const max = Math.max(1, ...d.porDia.flatMap((f) => Object.values(f.dias)));
  return (
    <Seccion titulo="Casos asignados por día">
      <Barras filas={d.dias.map((x) => [diaCorto(x), tot[x]])} />
      <div className="tabla-contenedor"><table className="tabla tabla-calor">
        <thead><tr><th>Asistente</th>{d.dias.map((x) => <th key={x}>{Number(x.slice(8))}</th>)}<th>Total</th></tr></thead>
        <tbody>
          {d.porDia.map((f) => (
            <tr key={f.asistente}><td>{f.asistente}</td>
              {d.dias.map((x) => { const v = f.dias[x] ?? 0; return <td key={x} style={{ background: v ? `rgba(23,63,122,${(0.08 + (v / max) * 0.5).toFixed(2)})` : undefined, color: v / max > 0.6 ? "#fff" : undefined }}>{v || ""}</td>; })}
              <td><strong>{N(f.total)}</strong></td></tr>
          ))}
          <tr className="t"><td>Total</td>{d.dias.map((x) => <td key={x}>{N(tot[x])}</td>)}<td>{N(d.porDia.reduce((s, f) => s + f.total, 0))}</td></tr>
        </tbody>
      </table></div>
    </Seccion>
  );
}

// Indicadores por asistente en cada semana del mes
function PorSemana({ d }) {
  const tot = d.semanas.map((_, i) => {
    const s = d.porSemana.map((f) => f.semanas[i]);
    const asig = s.reduce((t, x) => t + x.asignados, 0), cerr = s.reduce((t, x) => t + x.cerrados, 0);
    return { asignados: asig, cerrados: cerr, pct: asig ? (cerr / asig) * 100 : null };
  });
  return (
    <>
      <Cifras items={d.semanas.map((s, i) => [tot[i].asignados ? P(Math.round(tot[i].pct * 10) / 10) : "–", `${s.nombre} · ${N(tot[i].cerrados)} de ${N(tot[i].asignados)}`, semaforo(tot[i].pct)])} />
      <Seccion titulo="Indicadores por asistente y semana">
        <div className="tabla-contenedor"><table className="tabla tabla-backlog">
          <thead>
            <tr><th rowSpan={2}>Asistente</th>{d.semanas.map((s) => <th key={s.nombre} colSpan={3} className="grupo">{s.nombre}</th>)}</tr>
            <tr>{d.semanas.map((s) => ["Asig.", "Cerr.", "% sol."].map((t) => <th key={s.nombre + t}>{t}</th>))}</tr>
          </thead>
          <tbody>{d.porSemana.map((f) => (
            <tr key={f.asistente}><td>{f.asistente}<br /><span className="suave">{f.coordinador}</span></td>
              {f.semanas.map((s, i) => [
                <td key={`a${i}`}>{s.asignados || ""}</td>, <td key={`c${i}`}>{s.cerrados || ""}</td>,
                <td key={`p${i}`} style={{ color: semaforo(s.pctSolucion), fontWeight: 600 }}>{s.asignados ? P(s.pctSolucion) : ""}</td>,
              ])}</tr>
          ))}</tbody>
        </table></div>
      </Seccion>
    </>
  );
}

// Comparativa con el mes anterior y desempeño por proveedor
function Comparativa({ d, mesAnt }) {
  const m = d.mes, a = d.anterior;
  const filas = [
    ["Backlog", a?.backlog, m.backlog, -1], ["Asignados", a?.asignados, m.asignados, 0], ["Cerrados", a?.cerrados, m.cerrados, 1],
    ["% solucionado", a?.pctSolucion, m.pctSolucion, 1, "%"], ["Horas de cierre", a?.horasCierre, m.horasCierre, -1, " h"], ["% cumplimiento SLA", a?.cumpleSla, m.cumpleSla, 1, "%"],
  ];
  return (
    <>
      <Seccion titulo={`${nombreMes(m.nombre)} frente a ${mesAnt}`}>
        <div className="tabla-contenedor"><table className="tabla">
          <thead><tr><th>Indicador</th><th>{mesAnt}</th><th>{nombreMes(m.nombre)}</th><th>Variación</th></tr></thead>
          <tbody>{filas.map(([t, x, y, mejor, u = ""]) => (
            <tr key={t}><td>{t}</td><td>{x == null ? "Sin dato" : `${N(x, u ? 1 : 0)}${u}`}</td><td><strong>{y == null ? "–" : `${N(y, u ? 1 : 0)}${u}`}</strong></td>
              <td><Chip v={dif(y, x)} mejor={mejor} unidad={u === "%" ? " pp" : u} d={u ? 1 : 0} /></td></tr>
          ))}</tbody>
        </table></div>
        <p className="nt0">El mes en curso va hasta el {fecha(d.corte.fecha)}; el mes anterior es el último reporte de ese mes.</p>
      </Seccion>
      <Seccion titulo="Backlog por coordinador">
        <BarrasComparadas anterior={mesAnt} actual={nombreMes(m.nombre)}
          filas={m.porCoordinador.map((c) => [c.coordinador, a?.porCoordinador.find((x) => x.coordinador === c.coordinador)?.backlog ?? null, c.backlog])} />
      </Seccion>
      <Seccion titulo="Desempeño por proveedor">
        <div className="tabla-contenedor"><table className="tabla">
          <thead><tr><th>Proveedor</th><th>Asistentes</th><th>Backlog</th><th>Asignados</th><th>Cerrados</th><th>% solucionado</th></tr></thead>
          <tbody>{d.porProveedor.map((p) => (
            <tr key={p.proveedor}><td>{p.proveedor}</td><td>{N(p.asistentes)}</td><td>{N(p.backlog)}</td><td>{N(p.asignados)}</td><td>{N(p.cerrados)}</td>
              <td><BarraDato v={p.pctSolucion} max={100} color={semaforo(p.pctSolucion)} texto={P(p.pctSolucion)} /></td></tr>
          ))}</tbody>
        </table></div>
      </Seccion>
    </>
  );
}

// Casos del reporte con filtro
const GRUPOS = [["", "Todos"], ["abierto", "Abiertos"], ["repuesto", "Por repuesto"], ["cerrado", "Solucionados"]];
function Casos({ fecha: dia }) {
  const [grupo, setGrupo] = useState("abierto");
  const [q, setQ] = useState("");
  const [r, setR] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const t = setTimeout(() => {
      setR(null);
      api(`/backlog/casos?fecha=${dia}&grupo=${grupo}&q=${encodeURIComponent(q)}`).then(setR).catch((err) => setError(err.message));
    }, 250);
    return () => clearTimeout(t);
  }, [dia, grupo, q]);
  return (
    <Seccion titulo="Casos del reporte">
      <div className="acciones filtros-conectividad">
        <div className="pestanas">{GRUPOS.map(([k, t]) => <button key={k} type="button" className={`enlace pestana${grupo === k ? " activa" : ""}`} onClick={() => setGrupo(k)}>{t}</button>)}</div>
        <input type="search" placeholder="Número, asistente, coordinador, servicio…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar casos" />
      </div>
      {error && <p className="error">{error}</p>}
      {!r ? <p className="suave">Cargando…</p> : (
        <>
          <div className="tabla-contenedor"><table className="tabla">
            <thead><tr><th>Caso</th><th>Tipo</th><th>Estado</th><th>Servicio</th><th>Coordinador</th><th>Asistente</th><th>Proveedor</th><th>Registro</th><th>Solución</th></tr></thead>
            <tbody>{r.casos.map((c) => (
              <tr key={c.numero}><td><strong>{c.numero}</strong></td><td>{c.tipo ?? "–"}</td><td>{c.estado}</td><td>{c.servicio ?? "–"}</td><td>{c.coordinador ?? "–"}</td><td>{c.especialista}</td><td>{c.proveedor ?? "–"}</td>
                <td>{new Date(c.fechaRegistro).toLocaleString("es-CO", { dateStyle: "short", timeStyle: "short", timeZone: "America/Bogota" })}</td>
                <td>{c.fechaSolucion ? new Date(c.fechaSolucion).toLocaleString("es-CO", { dateStyle: "short", timeStyle: "short", timeZone: "America/Bogota" }) : "–"}</td></tr>
            ))}</tbody>
          </table></div>
          <p className="nt0">{r.total > r.casos.length ? `Se muestran ${N(r.casos.length)} de ${N(r.total)} casos; afine la búsqueda para ver otros.` : `${N(r.total)} casos.`}</p>
        </>
      )}
    </Seccion>
  );
}
