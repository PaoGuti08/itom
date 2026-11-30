import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api.js";
import { fecha, hoy } from "../formato.js";
import { descargarExcel, leerExcel } from "../lib/excel.js";
import { useSesion } from "../sesion.jsx";
import Encabezado from "../components/Encabezado.jsx";
import { Anillo, BarraDato, Barras, BarrasComparadas, Chip, Cifras, Linea, N, P, Tarjeta, semaforo } from "../components/GraficasInforme.jsx";

// CU12 Portal de Informes (RF15, RF16, RF17): POS, Conectividad, Compras y Activos de la semana, el mes o el año,
// el backlog de la mesa de ayuda y el consolidado de Operaciones TI frente al período anterior.
// Todo se calcula con los datos de ITOM; el backlog, con el reporte de casos que el gestor sube cada semana.
const TIPOS = [["semanal", "Semanal"], ["mensual", "Mensual"], ["anual", "Anual"]];
const PESTANAS = [["ops", "Operaciones TI"], ["pos", "POS"], ["con", "Conectividad"], ["bkl", "Backlog"], ["com", "Compras y Activos"]];
const AREAS = PESTANAS.filter(([k]) => k !== "ops");
const corto = (v, timeZone = "America/Bogota") => new Date(v).toLocaleDateString("es-CO", { day: "numeric", month: "short", timeZone }).replace(".", "");

// ¿El informe tiene datos? Si no, el botón queda punteado (pendiente de cargar)
function disponible(area, d) {
  if (!d) return null;
  if (area === "pos") return d.pos.ultimoCorte ? `Corte ${corto(d.pos.ultimoCorte)}` : null;
  if (area === "bkl") return d.backlog.corte ? `Corte ${corto(d.backlog.corte, "UTC")}` : null;
  if (area === "con") return d.conectividad.aperturas || d.conectividad.casosAbiertos ? d.periodo.nombre : null;
  if (area === "com") {
    const c = d.compras, a = d.activos;
    return c.registradas || c.recibidos || c.entregados || a.entradas || a.asignaciones || a.traslados || a.retiros ? d.periodo.nombre : null;
  }
  return AREAS.some(([k]) => disponible(k, d)) ? d.periodo.nombre : null;
}

function BotonInforme({ area, tipo, d, grande }) {
  const nota = disponible(area, d);
  const texto = TIPOS.find(([k]) => k === tipo)[1];
  const clase = `boton-informe${grande ? " grande" : ""}${d && !nota ? " pendiente" : ""}`;
  return (
    <Link className={clase} to={`/informes?pestana=${area}&tipo=${tipo}`}>
      <span className="nombre"><i className="punto" />{texto}</span>
      <small>{!d ? "Calculando…" : nota ?? "Sin datos"}</small>
    </Link>
  );
}

// Portada del portal: un bloque por área con sus informes semanal, mensual y anual, y el consolidado de Operaciones TI
function Portada() {
  const [datos, setDatos] = useState({});
  const [error, setError] = useState("");
  useEffect(() => {
    TIPOS.forEach(([t]) => api(`/informes?tipo=${t}`).then((d) => setDatos((x) => ({ ...x, [t]: d }))).catch((err) => setError(err.message)));
  }, []);
  return (
    <>
      <Encabezado />
      <main className="contenido ancho portal-informes">
        <Link to="/" className="volver">← Inicio</Link>
        <header className="portal-cabecera">
          <span className="antetitulo">Operaciones TI · {new Date().getFullYear()}</span>
          <h1>Portal de Informes</h1>
        </header>
        {error && <p className="error">{error}</p>}
        <div className="portal-areas">
          {AREAS.map(([k, t]) => (
            <section key={k} className="portal-area">
              <div className="portal-botones">
                {TIPOS.map(([tipo]) => <BotonInforme key={tipo} area={k} tipo={tipo} d={datos[tipo]} />)}
              </div>
              <div className="portal-etiqueta">{t}</div>
            </section>
          ))}
        </div>
        <section className="portal-consolidado">
          <h2>Informes Operaciones TI</h2>
          <div className="portal-botones fila">
            {TIPOS.map(([tipo]) => <BotonInforme key={tipo} area="ops" tipo={tipo} d={datos[tipo]} grande />)}
          </div>
        </section>
        <p className="suave portal-nota">Los botones punteados están pendientes de cargar su informe.</p>
      </main>
    </>
  );
}
const num = (v, u = "") => (v == null ? "Sin dato" : `${Number(v).toLocaleString("es-CO")}${u}`);
// Columnas del reporte de casos de la mesa de ayuda (las demás no salen del computador)
const COLUMNAS_BACKLOG = {
  "NUMERO DE CASO": "numero", "TIPO DE CASO": "tipo", "ESTADO": "estado", "ESPECIALISTA": "especialista",
  "FECHA REGISTRO": "fechaRegistro", "FECHA DE CIERRE": "fechaCierre", "FECHA REAL DE SOLUCION": "fechaSolucion",
  "COORDINADOR": "coordinador", "PROVEEDOR": "proveedor", "SERVICIOS": "servicio", "CUMPLE SLA": "cumpleSla",
};
const OPCIONALES_BACKLOG = ["TIPO DE CASO", "FECHA DE CIERRE", "FECHA REAL DE SOLUCION", "COORDINADOR", "PROVEEDOR", "SERVICIOS", "CUMPLE SLA"];

// Carga del reporte semanal de la mesa de ayuda (solo el gestor)
function CargarBacklog({ alCargar }) {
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
      setEstado(`Reporte del ${fecha(fechaCorte)} cargado: ${r.casos} casos (${r.abiertos} abiertos, ${r.porRepuesto} por repuesto, ${r.cerrados} cerrados)${r.sinCoordinador ? `; ${r.sinCoordinador} sin coordinador` : ""}.`);
      alCargar();
    } catch (err) {
      setEstado("");
      setError(err.message || "No se pudo leer el archivo. ¿Es un .xlsx?");
    }
  }

  return (
    <section className="tarjeta">
      <h2>Cargar reporte de casos</h2>
      <p className="suave">Suba el reporte general de casos de la mesa de ayuda (.xlsx o .csv). Si ya hay un reporte con la misma fecha de corte, se reemplaza.</p>
      <div className="acciones filtros-conectividad">
        <label className="opcion">Fecha de corte
          <input type="date" value={fechaCorte} max={hoy()} onChange={(e) => e.target.value && setFechaCorte(e.target.value)} />
        </label>
        <input type="file" accept=".xlsx,.csv" onChange={elegir} aria-label="Reporte de casos" />
      </div>
      {estado && <p className="texto-bien">{estado}</p>}
      {error && <p className="error">{error}</p>}
    </section>
  );
}

const fechaHora = (v) => new Date(v).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Bogota" });

export default function Informes() {
  const [params] = useSearchParams();
  return params.get("pestana") ? <Visor key={params.toString()} /> : <Portada />;
}

function Visor() {
  const [params] = useSearchParams();
  const [menu, setMenu] = useState(false);
  const [tipo, setTipo] = useState(TIPOS.some(([k]) => k === params.get("tipo")) ? params.get("tipo") : "mensual");
  const [dia, setDia] = useState(hoy());
  const pestana = PESTANAS.some(([k]) => k === params.get("pestana")) ? params.get("pestana") : "ops";
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState("");
  const [recargar, setRecargar] = useState(0);
  const { usuario } = useSesion();

  useEffect(() => {
    setError("");
    api(`/informes?tipo=${tipo}&fecha=${dia}`).then(setDatos).catch((err) => setError(err.message));
  }, [tipo, dia, recargar]);

  async function exportar() {
    const d = datos;
    try {
      await descargarExcel(`informe-${d.periodo.tipo}-${d.periodo.desde}.xlsx`, [
        {
          nombre: "Operaciones TI",
          columnas: [
            { titulo: "Área", ancho: 14, valor: (f) => f.area },
            { titulo: "Indicador", ancho: 42, valor: (f) => f.indicador },
            { titulo: d.periodo.nombre, ancho: 18, valor: (f) => f.actual },
            { titulo: d.anterior.nombre, ancho: 18, valor: (f) => f.anterior },
            { titulo: "Variación", ancho: 11, valor: (f) => f.variacion },
            { titulo: "Unidad", ancho: 12, valor: (f) => f.unidad },
            { titulo: "Meta", ancho: 26, valor: (f) => f.meta ?? "" },
          ],
          filas: d.consolidado,
        },
        {
          nombre: "POS por coordinador",
          columnas: [
            { titulo: "Coordinador", ancho: 28, valor: (c) => c.coordinador },
            { titulo: "Reportados", ancho: 12, valor: (c) => c.reportados },
            { titulo: "Solucionados", ancho: 12, valor: (c) => c.solucionados },
            { titulo: "Tasa de solución %", ancho: 14, valor: (c) => c.tasaSolucion },
            { titulo: "Inoperativas al cierre", ancho: 14, valor: (c) => c.inoperativas },
          ],
          filas: d.pos.porCoordinador,
        },
        {
          nombre: "Backlog por asistente",
          columnas: [
            { titulo: "Coordinador", ancho: 26, valor: (a) => a.coordinador },
            { titulo: "Asistente", ancho: 26, valor: (a) => a.asistente },
            { titulo: "Abiertos", ancho: 10, valor: (a) => a.abiertos },
            { titulo: "Por repuesto", ancho: 12, valor: (a) => a.porRepuesto },
            { titulo: "Backlog", ancho: 10, valor: (a) => a.backlog },
            { titulo: "Asignados", ancho: 10, valor: (a) => a.asignados },
            { titulo: "Cerrados", ancho: 10, valor: (a) => a.cerrados },
            { titulo: "% solucionado", ancho: 13, valor: (a) => a.pctSolucion },
            { titulo: "Horas de cierre (prom.)", ancho: 14, valor: (a) => a.horasCierre },
          ],
          filas: d.backlog.porAsistente,
        },
        {
          nombre: "Aperturas",
          columnas: [
            { titulo: "Tienda", ancho: 10, valor: (a) => a.tienda },
            { titulo: "Nombre", ancho: 28, valor: (a) => a.nombre },
            { titulo: "Regional", ancho: 9, valor: (a) => a.regional },
            { titulo: "Apertura", ancho: 12, valor: (a) => fecha(a.apertura) },
            { titulo: "Instalación", ancho: 12, valor: (a) => (a.instalacion ? fecha(a.instalacion) : "Pendiente") },
            { titulo: "Con conectividad", ancho: 14, valor: (a) => (a.conConectividad ? "Sí" : "No") },
          ],
          filas: d.conectividad.detalleAperturas,
        },
      ]);
    } catch (err) {
      setError(`No se pudo exportar: ${err.message}`);
    }
  }

  const d = datos;
  const ant = d?.previo;
  const nombreTipo = TIPOS.find(([k]) => k === tipo)[1];
  const nombreArea = PESTANAS.find(([k]) => k === pestana)[1];
  return (
    <>
      <Encabezado />
      <main className="contenido ancho portal-informes">
        <div className="visor-barra">
          <Link to="/informes" className="visor-inicio" title="Volver al portal" aria-label="Volver al portal">⌂</Link>
          <div className="visor-titulo">
            <span className="antetitulo">Portal de Informes · {nombreArea}</span>
            <strong>Informe {nombreTipo.toLowerCase()}</strong>
          </div>
          <div className="pestanas visor-tipos">
            {TIPOS.map(([k, t]) => (
              <button key={k} type="button" className={`enlace pestana${tipo === k ? " activa" : ""}`} onClick={() => { setTipo(k); setDia(hoy()); }}>{t}</button>
            ))}
          </div>
          <div className="visor-exportar">
            <button type="button" className="secundario" onClick={() => setMenu((m) => !m)} disabled={!d} aria-expanded={menu}>⤓ Exportar</button>
            {menu && (
              <div className="menu-exportar">
                <button type="button" onClick={() => { setMenu(false); exportar(); }}>Excel (.xlsx)</button>
                <button type="button" onClick={() => { setMenu(false); setTimeout(() => window.print(), 50); }}>PDF (imprimir)</button>
              </div>
            )}
          </div>
        </div>

        {d && (
          <nav className="mt" aria-label="Período del informe">
            {d.serie.map((s) => (
              <button key={s.desde} type="button" className={s.desde === d.periodo.desde ? "on" : ""} onClick={() => setDia(s.desde)}>{s.periodo}</button>
            ))}
            <label className="mt-fecha" title="Otro período">
              <input type="date" value={dia} max={hoy()} onChange={(e) => e.target.value && setDia(e.target.value)} aria-label="Período que contiene la fecha" />
            </label>
          </nav>
        )}
        {pestana === "bkl" && usuario.rol === "gestor" && <CargarBacklog alCargar={() => setRecargar((n) => n + 1)} />}
        {error && <p className="error">{error}</p>}
        {!d ? !error && <p className="suave">Calculando…</p> : (
          <article className="informe">
            <header className="informe-cabecera">
              <h1>Informe {nombreTipo.toLowerCase()} {pestana === "ops" ? "Operaciones TI" : nombreArea}<small>Cierre {d.periodo.nombre}</small></h1>
              <div className="per">Período del informe<br /><span>{fecha(d.periodo.desde)} al {fecha(d.periodo.hasta)}</span><br /><span className="suave">Alcance: {d.alcance}</span></div>
            </header>
            {pestana === "ops" && <InformeOperaciones d={d} ant={ant} />}
            {pestana === "pos" && <InformePos d={d} ant={ant} />}
            {pestana === "con" && <InformeConectividad d={d} ant={ant} />}
            {pestana === "bkl" && <InformeBacklog d={d} ant={ant} />}
            {pestana === "com" && <InformeCompras d={d} ant={ant} />}
          </article>
        )}
      </main>
    </>
  );
}

// ---------- Contenido de cada informe ----------
const dif = (a, b) => (a == null || b == null ? null : a - b);
const serieDe = (d, campo) => d.serie.map((s) => [s.periodo, s[campo]]);
const valores = (d, campo) => d.serie.map((s) => s[campo]);
const diasColor = (v) => (v == null ? "var(--mu)" : v <= 5 ? "var(--g)" : v <= 10 ? "var(--y)" : "var(--r)");

// Resumen ejecutivo: el indicador con mejor resultado y el de mayor oportunidad de mejora frente al período anterior
function resumen(d) {
  const L = d.consolidado
    .filter((f) => f.mejor && f.actual != null && f.anterior != null)
    .map((f) => {
      const s = (f.actual - f.anterior) * (f.mejor === "sube" ? 1 : -1);
      return { ...f, s: f.unidad === "%" ? s / Math.max(Math.min(f.anterior, 100 - f.anterior), 0.5) : f.anterior ? s / Math.abs(f.anterior) : 0 };
    })
    .sort((a, b) => b.s - a.s);
  if (!L.length) return `Sin suficientes datos para comparar ${d.periodo.nombre} con ${d.anterior.nombre}.`;
  const u = (f, x) => `${N(x, Number.isInteger(x) ? 0 : 1)}${f.unidad === "%" ? "%" : ` ${f.unidad}`}`;
  const v = (f) => u(f, f.actual);
  const nom = (f) => (/^[A-Z][a-záéíóú]/.test(f.indicador) ? f.indicador.charAt(0).toLowerCase() + f.indicador.slice(1) : f.indicador);
  const mov = (f) => (f.actual === f.anterior ? "se mantuvo en " : f.actual > f.anterior ? "subió a " : "bajó a ");
  const b = L[0], w = L[L.length - 1], antN = d.anterior.nombre.toLowerCase();
  let t = b.s > 0 ? `Lo más destacado: ${nom(b)} ${mov(b)}${v(b)} (en ${antN} fue ${u(b, b.anterior)}).` : `Ningún indicador mejoró frente a ${antN}.`;
  if (w !== b && w.s < 0) t += ` La mayor oportunidad de mejora está en ${nom(w)}, que ${mov(w)}${v(w)} frente a ${antN}.`;
  return t;
}

const Seccion = ({ titulo, children }) => <section className="seccion-informe"><h2>{titulo}</h2>{children}</section>;
const Graficas = ({ children }) => <Seccion titulo="Gráficas por indicador"><div className="ch">{children}</div></Seccion>;

function InformeOperaciones({ d, ant }) {
  const c = d.conectividad, a = d.anterior.nombre;
  return (
    <>
      <div className="top">
        <p><b>Resumen ejecutivo</b>{resumen(d)}</p>
        <Tarjeta titulo="Productividad" fondo="azul" valor={N(d.backlog.cerrados)} texto="Casos solucionados" serie={valores(d, "cerrados")}
          valor2={P(d.backlog.pctSolucion)} texto2="% de solución" color2={semaforo(d.backlog.pctSolucion)} anterior={a}
          variaciones={[{ v: dif(d.backlog.cerrados, ant.backlog.cerrados), texto: "casos" }]} sinDatos={d.backlog.cerrados == null} />
        <Tarjeta titulo="Backlog" fondo="naranja" valor={N(d.backlog.backlog)} texto="Casos pendientes" serie={valores(d, "backlog")}
          valor2={N(d.backlog.porRepuesto)} texto2="Pendientes por repuesto" anterior={a}
          variaciones={[{ v: dif(d.backlog.backlog, ant.backlog.backlog), mejor: -1, texto: "casos" }]} sinDatos={d.backlog.backlog == null} />
        <Tarjeta titulo="POS Offline" fondo="verde" valor={N(d.pos.inoperativas)} texto="POS inoperativas" serie={valores(d, "disponibilidad")}
          valor2={P(d.pos.disponibilidad)} texto2="Disponibilidad POS" color2={semaforo(d.pos.disponibilidad)} anterior={a}
          variaciones={[{ v: dif(d.pos.inoperativas, ant.pos.inoperativas), mejor: -1, texto: "inoperativas" }, { v: dif(d.pos.disponibilidad, ant.pos.disponibilidad), unidad: " pp", d: 1, texto: "disponibilidad" }]} sinDatos={d.pos.inoperativas == null} />
        <Tarjeta titulo="Conectividad aperturas" fondo="morado" valor={`${N(c.conConectividad)} / ${N(c.aperturas)}`} texto="Con conectividad / abiertas" serie={valores(d, "pctConConectividad")}
          valor2={P(c.pctConConectividad)} texto2="Conectividad instalada" color2={semaforo(c.pctConConectividad)} anterior={a}
          variaciones={[{ v: dif(c.aperturas, ant.conectividad.aperturas), mejor: 0, texto: "aperturas" }]} />
        <Tarjeta titulo="Compras" fondo="turquesa" valor={N(d.compras.registradas)} texto="Solicitudes registradas" serie={valores(d, "registradas")}
          valor2={N(d.compras.entregados)} texto2="Equipos entregados" anterior={a}
          variaciones={[{ v: dif(d.compras.registradas, ant.compras.registradas), mejor: 0, texto: "solicitudes" }]} />
        <Tarjeta titulo="Activos" fondo="rosa" valor={N(d.activos.entradas)} texto="Entradas registradas" serie={valores(d, "entradas")}
          valor2={N(d.activos.asignaciones)} texto2="Asignaciones" anterior={a}
          variaciones={[{ v: dif(d.activos.entradas, ant.activos.entradas), mejor: 0, texto: "entradas" }]} />
      </div>
      <Seccion titulo={`Comparativo ${d.periodo.nombre} vs ${d.anterior.nombre}`}>
        <div className="tabla-contenedor">
          <table className="tabla">
            <thead><tr><th>Área</th><th>Indicador</th><th>{d.anterior.nombre}</th><th>{d.periodo.nombre}</th><th>Variación</th><th>Meta</th></tr></thead>
            <tbody>
              {d.consolidado.map((f) => (
                <tr key={f.indicador}>
                  <td className="suave">{f.area}</td>
                  <td>{f.indicador}</td>
                  <td>{num(f.anterior, f.unidad === "%" ? " %" : "")}</td>
                  <td><strong>{num(f.actual, f.unidad === "%" ? " %" : "")}</strong> {f.actual != null && f.unidad !== "%" && <span className="suave">{f.unidad}</span>}</td>
                  <td><Chip v={f.variacion} mejor={f.mejor === "sube" ? 1 : f.mejor === "baja" ? -1 : 0} unidad={f.unidad === "%" ? " pp" : ""} d={Number.isInteger(f.variacion) ? 0 : 1} /></td>
                  <td className="suave">{f.meta ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Seccion>
      <Graficas>
        <Linea titulo="Tasa de solución POS" puntos={serieDe(d, "tasaSolucion")} unidad="%" color="#173f7a" />
        <Linea titulo="% Disponibilidad POS" puntos={serieDe(d, "disponibilidad")} unidad="%" color="#1f9d55" />
        <Linea titulo="Backlog nacional (casos)" puntos={serieDe(d, "backlog")} formato={(v) => N(v)} mejor={-1} color="#6a4a9a" />
        <Linea titulo="Conectividad aperturas (%)" puntos={serieDe(d, "pctConConectividad")} unidad="%" color="#0f7c80" min={0} max={100} />
      </Graficas>
    </>
  );
}

// Tarjeta de POS por coordinador: tasa de solución con barra y cambio frente al período anterior
function TarjetaPos({ c, previo, total }) {
  const col = semaforo(c.tasaSolucion);
  const dv = previo?.tasaSolucion != null && c.tasaSolucion != null ? c.tasaSolucion - previo.tasaSolucion : null;
  return (
    <div style={{ "--pc": total ? "#e6efff" : col === "var(--g)" ? "#e6f4ec" : col === "var(--y)" ? "#fff6dc" : "#fbe7ee", "--ac": total ? "#173f7a" : col }}>
      <h5>{c.coordinador}</h5>
      <div className="n" style={{ color: col }}>{P(c.tasaSolucion)}</div>
      <div className="l">Tasa de solución</div>
      <div className="gb"><i style={{ width: `${c.tasaSolucion ?? 0}%`, background: col }} /></div>
      <div className="ft"><span><b>{N(c.solucionados)}</b> de {N(c.reportados)} · {N(c.inoperativas)} inoperativas</span>{dv != null && !total && <Chip v={dv} unidad=" pp" d={1} />}</div>
    </div>
  );
}

function InformePos({ d, ant }) {
  const p = d.pos;
  if (!p.ultimoCorte) return <p className="pend"><b>Sin cortes de monitoreo de POS</b>No hay cortes en {d.periodo.nombre.toLowerCase()}. Elija otro período arriba.</p>;
  const total = { coordinador: "Total nacional", reportados: p.reportados, solucionados: p.solucionados, inoperativas: p.inoperativas, tasaSolucion: p.tasaSolucion };
  return (
    <>
      <Seccion titulo="POS Offline · Estado operativo">
        <p className="nt0">{p.cortes} cortes · último del {fechaHora(p.ultimoCorte)} · las tiendas cerradas no cuentan.</p>
        <Cifras items={[
          [N(p.puestos), "Puestos POS"], [N(p.puestos - p.inoperativas), "POS operativas"], [N(p.inoperativas), "POS inoperativas"],
          [P(p.disponibilidad), "Disponibilidad POS", semaforo(p.disponibilidad)], [P(p.tasaSolucion), `Tasa de solución (${p.solucionados} de ${p.reportados})`, semaforo(p.tasaSolucion)],
        ]} />
        <div className="pt">
          {[...p.porCoordinador].sort((a, b) => (a.tasaSolucion ?? 0) - (b.tasaSolucion ?? 0)).map((c) => (
            <TarjetaPos key={c.coordinador} c={c} previo={ant.pos.porCoordinador?.find((x) => x.coordinador === c.coordinador)} />
          ))}
          <TarjetaPos c={total} total />
        </div>
        <p className="nt0">Semáforo de la tasa de solución: verde 90 % o más, amarillo de 70 % a 89 %, rojo menos de 70 %. ▲▼ = cambio frente a {d.anterior.nombre.toLowerCase()}.</p>
      </Seccion>
      <Seccion titulo="Detalle por coordinador">
        <div className="tabla-contenedor">
          <table className="tabla">
            <thead><tr><th>Coordinador</th><th>Reportados</th><th>Solucionados</th><th>Tasa de solución</th><th>Inoperativas al cierre</th></tr></thead>
            <tbody>
              {p.porCoordinador.map((c) => (
                <tr key={c.coordinador}><td>{c.coordinador}</td><td>{N(c.reportados)}</td><td>{N(c.solucionados)}</td><td style={{ color: semaforo(c.tasaSolucion), fontWeight: 700 }}>{P(c.tasaSolucion)}</td><td>{N(c.inoperativas)}</td></tr>
              ))}
              <tr className="t"><td>Total general</td><td>{N(p.reportados)}</td><td>{N(p.solucionados)}</td><td>{P(p.tasaSolucion)}</td><td>{N(p.inoperativas)}</td></tr>
            </tbody>
          </table>
        </div>
      </Seccion>
      <Graficas>
        <Linea titulo="Tasa de solución POS" puntos={serieDe(d, "tasaSolucion")} unidad="%" color="#173f7a" />
        <Linea titulo="% Disponibilidad POS" puntos={serieDe(d, "disponibilidad")} unidad="%" color="#1f9d55" />
        <Linea titulo="POS inoperativas al cierre" puntos={serieDe(d, "inoperativas")} formato={(v) => N(v)} mejor={-1} color="#d64545" />
      </Graficas>
    </>
  );
}

function InformeConectividad({ d, ant }) {
  const c = d.conectividad, a = d.anterior.nombre;
  return (
    <>
      <div className="top">
        <p><b>Resumen</b>{c.aperturas ? `En ${d.periodo.nombre.toLowerCase()} abrieron ${c.aperturas} tiendas y ${c.conConectividad} quedaron con conectividad instalada (${P(c.pctConConectividad)}).` : `Sin aperturas en ${d.periodo.nombre.toLowerCase()}.`} Se reportaron {N(c.casosAbiertos)} casos al operador.</p>
        <Tarjeta titulo="Aperturas" fondo="morado" valor={`${N(c.conConectividad)} / ${N(c.aperturas)}`} texto="Con conectividad / abiertas" serie={valores(d, "pctConConectividad")}
          valor2={P(c.pctConConectividad)} texto2="Conectividad instalada" color2={semaforo(c.pctConConectividad)} anterior={a}
          variaciones={[{ v: dif(c.aperturas, ant.conectividad.aperturas), mejor: 0, texto: "aperturas" }]} />
        <Tarjeta titulo="Instalación" fondo="turquesa" valor={N(c.instalaciones)} texto="Canales instalados"
          valor2={c.diasHabilesInstalacion == null ? "–" : N(c.diasHabilesInstalacion, 1)} texto2="Días hábiles de instalación (prom.)" color2={diasColor(c.diasHabilesInstalacion)} anterior={a}
          variaciones={[{ v: dif(c.instalaciones, ant.conectividad.instalaciones), texto: "instalados" }]} />
        <Tarjeta titulo="Casos con el operador" fondo="rosa" valor={N(c.casosAbiertos)} texto="Casos reportados" serie={valores(d, "casosConectividad")}
          valor2={c.minutosPromedio == null ? "–" : `${N(c.minutosPromedio)} min`} texto2="Tiempo promedio de caída" anterior={a}
          variaciones={[{ v: dif(c.casosAbiertos, ant.conectividad.casosAbiertos), mejor: -1, texto: "casos" }, { v: dif(c.casosCerrados, ant.conectividad.casosCerrados), texto: "cerrados" }]} />
      </div>
      <Seccion titulo={`Conectividad aperturas · ${d.periodo.nombre}`}>
        <div className="lg"><span><i style={{ background: "var(--g)" }} />% ≥ 90 · días ≤ 5</span><span><i style={{ background: "var(--y)" }} />70–89 % · 6–10 días</span><span><i style={{ background: "var(--r)" }} />&lt; 70 % · &gt; 10 días</span></div>
        <Cifras items={[
          [N(c.aperturas), "Tiendas abiertas"], [N(c.conConectividad), "Con conectividad"], [N(c.aperturas - c.conConectividad), "Pendientes"],
          [P(c.pctConConectividad), "% conectividad", semaforo(c.pctConConectividad)], [c.diasHabilesInstalacion == null ? "–" : N(c.diasHabilesInstalacion, 1), "Prom. días hábiles de instalación", diasColor(c.diasHabilesInstalacion)],
        ]} />
        {c.detalleAperturas.length > 0 && (
          <div className="tabla-contenedor">
            <table className="tabla">
              <thead><tr><th>Tienda</th><th>Nombre</th><th>Regional</th><th>Apertura</th><th>Instalación</th><th>Estado</th></tr></thead>
              <tbody>
                {c.detalleAperturas.map((x) => (
                  <tr key={x.tienda}>
                    <td>{x.tienda}</td><td>{x.nombre}</td><td>{x.regional}</td><td>{fecha(x.apertura)}</td><td>{x.instalacion ? fecha(x.instalacion) : "—"}</td>
                    <td>{x.conConectividad ? <span className="chip" style={{ color: "var(--g)" }}>Con conectividad</span> : <span className="chip" style={{ color: "var(--r)" }}>Pendiente</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Seccion>
      <Seccion titulo="Casos con el operador">
        <Cifras items={[[N(c.casosAbiertos), "Casos reportados"], [N(c.casosCerrados), "Casos cerrados"], [c.minutosPromedio == null ? "–" : `${N(c.minutosPromedio)} min`, "Tiempo promedio de caída"]]} />
        <p className="nt0">Meta del operador: 99,7 % de disponibilidad al mes por servicio. Detalle por operador en <Link to="/conectividad?vista=casos">Conectividad › Casos</Link>.</p>
      </Seccion>
      <Graficas>
        <Linea titulo="Conectividad aperturas (%)" puntos={serieDe(d, "pctConConectividad")} unidad="%" color="#0f7c80" min={0} max={100} />
        <Linea titulo="Casos reportados al operador" puntos={serieDe(d, "casosConectividad")} formato={(v) => N(v)} mejor={-1} color="#d1495b" />
        <Linea titulo="Tiendas abiertas" puntos={serieDe(d, "aperturas")} formato={(v) => N(v)} mejor={0} color="#7b5ea7" />
      </Graficas>
    </>
  );
}

function InformeBacklog({ d, ant }) {
  const b = d.backlog, a = d.anterior.nombre;
  if (!b.corte) return <p className="pend"><b>Sin reporte de casos</b>No hay reportes de la mesa de ayuda en {d.periodo.nombre.toLowerCase()}. Elija otro período arriba.</p>;
  const coord = [...b.porCoordinador].sort((x, y) => y.backlog - x.backlog);
  const totalAnt = ant.backlog.backlog;
  const topBacklog = [...b.porAsistente].filter((x) => x.backlog > 0).sort((x, y) => y.backlog - x.backlog).slice(0, 10);
  const totalCerr = b.porAsistente.reduce((s, x) => s + x.cerrados, 0);
  const topAporte = [...b.porAsistente].filter((x) => x.cerrados > 0).sort((x, y) => y.cerrados - x.cerrados).slice(0, 10).map((x) => ({ ...x, aporte: totalCerr ? (x.cerrados / totalCerr) * 100 : 0 }));
  return (
    <>
      <div className="top">
        <p><b>Resumen</b>Con corte al {fecha(b.corte)} el backlog es de {N(b.backlog)} casos{totalAnt != null ? ` (${b.backlog - totalAnt >= 0 ? "+" : ""}${N(b.backlog - totalAnt)} frente a ${a.toLowerCase()})` : ""}. Se solucionaron {N(b.cerrados)} de {N(b.asignados)} casos asignados ({P(b.pctSolucion)}; meta ≥ 90 %).</p>
        <Tarjeta titulo="Backlog" fondo="naranja" valor={N(b.backlog)} texto="Casos pendientes" serie={valores(d, "backlog")}
          valor2={N(b.porRepuesto)} texto2="Pendientes por repuesto" anterior={a}
          variaciones={[{ v: dif(b.backlog, ant.backlog.backlog), mejor: -1, texto: "casos" }]} />
        <Tarjeta titulo="Productividad" fondo="azul" valor={N(b.cerrados)} texto={`Solucionados de ${N(b.asignados)} asignados`} serie={valores(d, "pctSolucion")}
          valor2={P(b.pctSolucion)} texto2="% de solución · meta ≥ 90 %" color2={semaforo(b.pctSolucion)} anterior={a}
          variaciones={[{ v: dif(b.pctSolucion, ant.backlog.pctSolucion), unidad: " pp", d: 1, texto: "solución" }]} />
        <Tarjeta titulo="Tiempo de cierre" fondo="morado" valor={b.horasCierre == null ? "–" : `${N(b.horasCierre, 1)} h`} texto="Promedio de cierre"
          valor2={N(b.abiertos)} texto2="Casos abiertos (sin repuesto)" anterior={a}
          variaciones={[{ v: dif(b.horasCierre, ant.backlog.horasCierre), mejor: -1, unidad: " h", d: 1, texto: "cierre" }]} />
      </div>
      <Seccion titulo="Backlog nacional">
        <div className="bnw">
          <div><h3>Backlog nacional · participación</h3><Anillo filas={coord.map((c) => [c.coordinador, c.backlog])} dif={totalAnt != null ? b.backlog - totalAnt : null} /></div>
          <div><h3>{a} vs {d.periodo.nombre}</h3>
            <BarrasComparadas anterior="Período anterior" actual="Período actual"
              filas={coord.map((c) => [c.coordinador, ant.backlog.porCoordinador?.find((x) => x.coordinador === c.coordinador)?.backlog ?? null, c.backlog])} />
          </div>
        </div>
      </Seccion>
      <div className="zs1">
        <Seccion titulo={`Top ${topBacklog.length} · Mal manejo en backlog`}>
          <div className="tabla-contenedor"><table className="tabla tm">
            <thead><tr><th>Coordinador</th><th>Asistente</th><th>Backlog</th></tr></thead>
            <tbody>{topBacklog.map((x) => <tr key={x.coordinador + x.asistente}><td>{x.coordinador}</td><td>{x.asistente}</td><td><BarraDato v={x.backlog} max={topBacklog[0]?.backlog} color="var(--r)" texto={N(x.backlog)} /></td></tr>)}</tbody>
          </table></div>
        </Seccion>
        <Seccion titulo={`Top ${topAporte.length} · Aporte al solucionado`}>
          <div className="tabla-contenedor"><table className="tabla ta">
            <thead><tr><th>Coordinador</th><th>Asistente</th><th>Asignados</th><th>Solucionado</th><th>Aporte</th></tr></thead>
            <tbody>{topAporte.map((x) => <tr key={x.coordinador + x.asistente}><td>{x.coordinador}</td><td>{x.asistente}</td><td>{N(x.asignados)}</td><td>{P(x.pctSolucion)}</td><td><BarraDato v={x.aporte} max={topAporte[0]?.aporte} color="var(--g)" texto={`${N(x.aporte, 1)}%`} /></td></tr>)}</tbody>
          </table></div>
        </Seccion>
      </div>
      <Seccion titulo="Productividad por coordinador">
        <div className="tabla-contenedor">
          <table className="tabla">
            <thead><tr><th>Coordinador</th><th>Abiertos</th><th>Por repuesto</th><th>Backlog</th><th>Asignados</th><th>Cerrados</th><th>% solucionado</th><th>Cierre (prom.)</th></tr></thead>
            <tbody>
              {coord.map((c) => (
                <tr key={c.coordinador}><td>{c.coordinador}</td><td>{N(c.abiertos)}</td><td>{N(c.porRepuesto)}</td><td><strong>{N(c.backlog)}</strong></td><td>{N(c.asignados)}</td><td>{N(c.cerrados)}</td><td style={{ color: semaforo(c.pctSolucion), fontWeight: 700 }}>{P(c.pctSolucion)}</td><td>{c.horasCierre == null ? "–" : `${N(c.horasCierre, 1)} h`}</td></tr>
              ))}
              <tr className="t"><td>Total</td><td>{N(b.abiertos)}</td><td>{N(b.porRepuesto)}</td><td>{N(b.backlog)}</td><td>{N(b.asignados)}</td><td>{N(b.cerrados)}</td><td>{P(b.pctSolucion)}</td><td>{b.horasCierre == null ? "–" : `${N(b.horasCierre, 1)} h`}</td></tr>
            </tbody>
          </table>
        </div>
        <p className="nt0">Reporte con corte al {fecha(b.corte)} · asignados: casos registrados en el período · cerrados: solucionados en el período · los cancelados no cuentan.</p>
      </Seccion>
      <Graficas>
        <Linea titulo="Backlog nacional (casos)" puntos={serieDe(d, "backlog")} formato={(v) => N(v)} mejor={-1} color="#6a4a9a" />
        <Linea titulo="% de casos solucionados" puntos={serieDe(d, "pctSolucion")} unidad="%" color="#173f7a" />
      </Graficas>
    </>
  );
}

function InformeCompras({ d, ant }) {
  const c = d.compras, m = d.activos, a = d.anterior.nombre;
  const movs = [["Entradas", m.entradas], ["Asignaciones", m.asignaciones], ["Traslados", m.traslados], ["A reparación", m.reparaciones], ["Retiros", m.retiros]];
  return (
    <>
      <div className="top">
        <p><b>Resumen</b>En {d.periodo.nombre.toLowerCase()} se registraron {N(c.registradas)} solicitudes de compra ({N(c.renovacion)} de renovación por obsolescencia), se recibieron {N(c.recibidos)} equipos y se entregaron {N(c.entregados)}. Quedan {N(c.actasPendientes)} actas de entrega pendientes.</p>
        <Tarjeta titulo="Solicitudes" fondo="turquesa" valor={N(c.registradas)} texto="Solicitudes registradas" serie={valores(d, "registradas")}
          valor2={N(c.renovacion)} texto2="De renovación por obsolescencia" anterior={a}
          variaciones={[{ v: dif(c.registradas, ant.compras.registradas), mejor: 0, texto: "solicitudes" }]} />
        <Tarjeta titulo="Equipos" fondo="verde" valor={`${N(c.entregados)} / ${N(c.recibidos)}`} texto="Entregados / recibidos" serie={valores(d, "entregados")}
          valor2={N(c.actasPendientes)} texto2="Actas pendientes" color2={c.actasPendientes ? "var(--r)" : "var(--g)"} anterior={a}
          variaciones={[{ v: dif(c.entregados, ant.compras.entregados), texto: "entregados" }]} />
        <Tarjeta titulo="Activos" fondo="rosa" valor={N(m.entradas)} texto="Entradas registradas" serie={valores(d, "entradas")}
          valor2={N(m.asignaciones)} texto2="Asignaciones" anterior={a}
          variaciones={[{ v: dif(m.entradas, ant.activos.entradas), mejor: 0, texto: "entradas" }, { v: dif(m.retiros, ant.activos.retiros), mejor: 0, texto: "retiros" }]} />
      </div>
      <Seccion titulo="Compras">
        <Cifras items={[[N(c.registradas), "Solicitudes registradas"], [N(c.renovacion), "De renovación"], [N(c.recibidos), "Equipos recibidos"], [N(c.entregados), "Equipos entregados"], [N(c.actasPendientes), "Actas pendientes", c.actasPendientes ? "var(--r)" : "var(--g)"]]} />
      </Seccion>
      <Seccion titulo="Movimientos de activos">
        <div className="bnw">
          <div><h3>Movimientos · {d.periodo.nombre}</h3><Barras filas={movs} /></div>
          <div><h3>{a} vs {d.periodo.nombre}</h3>
            <BarrasComparadas anterior="Período anterior" actual="Período actual" mejor={0}
              filas={movs.map(([t, v], i) => [t, [ant.activos.entradas, ant.activos.asignaciones, ant.activos.traslados, ant.activos.reparaciones, ant.activos.retiros][i], v])} />
          </div>
        </div>
      </Seccion>
      <Graficas>
        <Linea titulo="Solicitudes de compra registradas" puntos={serieDe(d, "registradas")} formato={(v) => N(v)} mejor={0} color="#0f8a8f" />
        <Linea titulo="Entradas de activos" puntos={serieDe(d, "entradas")} formato={(v) => N(v)} mejor={0} color="#d1495b" />
      </Graficas>
    </>
  );
}
