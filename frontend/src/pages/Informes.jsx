import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api.js";
import { fecha, hoy } from "../formato.js";
import { descargarExcel, leerExcel } from "../lib/excel.js";
import { useSesion } from "../sesion.jsx";
import Encabezado from "../components/Encabezado.jsx";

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

// Flecha de la variación: verde si va en la dirección buena, rojo si no
function Variacion({ fila }) {
  if (fila.variacion == null || fila.variacion === 0) return <span className="suave">{fila.variacion === 0 ? "Igual" : "—"}</span>;
  const sube = fila.variacion > 0;
  const bien = fila.mejor == null ? null : (fila.mejor === "sube") === sube;
  return (
    <span className={bien == null ? "suave" : bien ? "texto-bien" : "texto-alerta"}>
      {sube ? "▲" : "▼"} {Math.abs(fila.variacion).toLocaleString("es-CO")}{fila.unidad === "%" ? " pts" : ""}
    </span>
  );
}

// Cifra con el valor del período anterior debajo
const Cifra = ({ valor, anterior, texto, unidad = "" }) => (
  <div>
    <strong>{num(valor, unidad)}</strong>
    <span>{texto}</span>
    {anterior !== undefined && <span className="suave">Anterior: {num(anterior, unidad)}</span>}
  </div>
);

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
    setDatos(null);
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
  return (
    <>
      <Encabezado />
      <main className="contenido ancho portal-informes">
        <div className="visor-barra">
          <Link to="/informes" className="visor-inicio" title="Volver al portal" aria-label="Volver al portal">⌂</Link>
          <div className="visor-titulo">
            <span className="antetitulo">Informe {TIPOS.find(([k]) => k === tipo)[1].toLowerCase()}</span>
            <h1>{PESTANAS.find(([k]) => k === pestana)[1]}</h1>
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
        <div className="acciones filtros-conectividad">
          <div className="pestanas">
            {TIPOS.map(([k, t]) => (
              <button key={k} type="button" className={`enlace pestana${tipo === k ? " activa" : ""}`} onClick={() => setTipo(k)}>{t}</button>
            ))}
          </div>
          <label className="opcion">Período que contiene el
            <input type="date" value={dia} max={hoy()} onChange={(e) => e.target.value && setDia(e.target.value)} />
          </label>
        </div>
        {d && <p className="suave">{d.periodo.nombre} frente a {d.anterior.nombre} · alcance: {d.alcance}</p>}

        {pestana === "bkl" && usuario.rol === "gestor" && <CargarBacklog alCargar={() => setRecargar((n) => n + 1)} />}
        {error && <p className="error">{error}</p>}
        {!d ? !error && <p className="suave">Calculando…</p> : (
          <>
            {pestana === "ops" && (
              <section className="tarjeta tabla-contenedor">
                <table className="tabla fija">
                  <thead><tr><th>Área</th><th>Indicador</th><th>{d.periodo.nombre}</th><th>{d.anterior.nombre}</th><th>Variación</th><th>Meta</th></tr></thead>
                  <tbody>
                    {d.consolidado.map((f) => (
                      <tr key={f.indicador}>
                        <td className="suave">{f.area}</td>
                        <td>{f.indicador}</td>
                        <td><strong>{num(f.actual, f.unidad === "%" ? " %" : "")}</strong> {f.actual != null && f.unidad !== "%" && <span className="suave">{f.unidad}</span>}</td>
                        <td>{num(f.anterior, f.unidad === "%" ? " %" : "")}</td>
                        <td><Variacion fila={f} /></td>
                        <td className="suave">{f.meta ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}

            {pestana === "pos" && (
              <section className="tarjeta tabla-contenedor">
                {!d.pos.ultimoCorte ? <p className="nota suave">No hay cortes de monitoreo de POS en este período.</p> : (
                  <>
                    <p className="nota suave">{d.pos.cortes} cortes · último del {fechaHora(d.pos.ultimoCorte)} · las tiendas cerradas no cuentan.</p>
                    <div className="cifras">
                      <Cifra valor={d.pos.puestos} texto="puestos POS" />
                      <Cifra valor={d.pos.inoperativas} anterior={ant.pos.inoperativas} texto="inoperativas al cierre" />
                      <Cifra valor={d.pos.disponibilidad} anterior={ant.pos.disponibilidad} unidad=" %" texto="disponibilidad POS" />
                      <Cifra valor={d.pos.tasaSolucion} anterior={ant.pos.tasaSolucion} unidad=" %" texto={`tasa de solución (${d.pos.solucionados} de ${d.pos.reportados})`} />
                    </div>
                    <table className="tabla fija">
                      <thead><tr><th>Coordinador</th><th>Reportados</th><th>Solucionados</th><th>Tasa de solución</th><th>Inoperativas al cierre</th></tr></thead>
                      <tbody>
                        {d.pos.porCoordinador.map((c) => (
                          <tr key={c.coordinador}><td>{c.coordinador}</td><td>{c.reportados}</td><td>{c.solucionados}</td><td>{num(c.tasaSolucion, " %")}</td><td>{c.inoperativas}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  </>
                )}
              </section>
            )}

            {pestana === "con" && (
              <>
                <section className="tarjeta">
                  <h2>Aperturas</h2>
                  <div className="cifras">
                    <Cifra valor={d.conectividad.aperturas} anterior={ant.conectividad.aperturas} texto="tiendas abiertas" />
                    <Cifra valor={d.conectividad.pctConConectividad} anterior={ant.conectividad.pctConConectividad} unidad=" %" texto={`abrieron con conectividad (${d.conectividad.conConectividad})`} />
                    <Cifra valor={d.conectividad.instalaciones} anterior={ant.conectividad.instalaciones} texto="canales instalados" />
                    <Cifra valor={d.conectividad.diasHabilesInstalacion} anterior={ant.conectividad.diasHabilesInstalacion} texto="días hábiles de instalación (prom.)" />
                  </div>
                  {d.conectividad.detalleAperturas.length > 0 && (
                    <table className="tabla compacta">
                      <thead><tr><th>Tienda</th><th>Regional</th><th>Apertura</th><th>Instalación</th><th>Estado</th></tr></thead>
                      <tbody>
                        {d.conectividad.detalleAperturas.map((a) => (
                          <tr key={a.tienda}>
                            <td>{a.tienda}<br /><span className="suave">{a.nombre}</span></td>
                            <td>{a.regional}</td>
                            <td>{fecha(a.apertura)}</td>
                            <td>{a.instalacion ? fecha(a.instalacion) : "—"}</td>
                            <td>{a.conConectividad ? <span className="texto-bien">Con conectividad</span> : <span className="texto-alerta">Pendiente</span>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </section>
                <section className="tarjeta">
                  <h2>Casos con el operador</h2>
                  <div className="cifras">
                    <Cifra valor={d.conectividad.casosAbiertos} anterior={ant.conectividad.casosAbiertos} texto="casos reportados" />
                    <Cifra valor={d.conectividad.casosCerrados} anterior={ant.conectividad.casosCerrados} texto="casos cerrados" />
                    <Cifra valor={d.conectividad.minutosPromedio} anterior={ant.conectividad.minutosPromedio} unidad=" min" texto="tiempo promedio de caída" />
                  </div>
                  <p className="suave">Meta del operador: 99,7 % de disponibilidad al mes por servicio. Detalle por operador en <Link to="/conectividad?vista=casos">Conectividad › Casos</Link>.</p>
                </section>
              </>
            )}

            {pestana === "bkl" && (
              <>
                <section className="tarjeta tabla-contenedor">
                  {!d.backlog.corte ? <p className="nota suave">No hay reportes de casos de la mesa de ayuda en este período.</p> : (
                    <>
                      <p className="nota suave">Reporte con corte al {fecha(d.backlog.corte)} · asignados: casos registrados en el período · cerrados: solucionados en el período · los cancelados no cuentan.</p>
                      <div className="cifras">
                        <Cifra valor={d.backlog.backlog} anterior={ant.backlog.backlog} texto="backlog al corte" />
                        <Cifra valor={d.backlog.abiertos} anterior={ant.backlog.abiertos} texto="abiertos" />
                        <Cifra valor={d.backlog.porRepuesto} anterior={ant.backlog.porRepuesto} texto="pendientes por repuesto" />
                        <Cifra valor={d.backlog.pctSolucion} anterior={ant.backlog.pctSolucion} unidad=" %" texto={`solucionados (${d.backlog.cerrados} de ${d.backlog.asignados}) · meta ≥ 90 %`} />
                        <Cifra valor={d.backlog.horasCierre} anterior={ant.backlog.horasCierre} unidad=" h" texto="tiempo promedio de cierre" />
                      </div>
                      <h2 className="titulo-tabla">Por coordinador</h2>
                      <table className="tabla fija">
                        <thead><tr><th>Coordinador</th><th>Abiertos</th><th>Por repuesto</th><th>Backlog</th><th>Asignados</th><th>Cerrados</th><th>% solucionado</th><th>Cierre (prom.)</th></tr></thead>
                        <tbody>
                          {d.backlog.porCoordinador.map((c) => (
                            <tr key={c.coordinador}><td>{c.coordinador}</td><td>{c.abiertos}</td><td>{c.porRepuesto}</td><td><strong>{c.backlog}</strong></td><td>{c.asignados}</td><td>{c.cerrados}</td><td>{num(c.pctSolucion, " %")}</td><td>{num(c.horasCierre, " h")}</td></tr>
                          ))}
                        </tbody>
                      </table>
                      <h2 className="titulo-tabla">Por asistente</h2>
                      <table className="tabla fija">
                        <thead><tr><th>Asistente</th><th>Abiertos</th><th>Por repuesto</th><th>Backlog</th><th>Asignados</th><th>Cerrados</th><th>% solucionado</th><th>Cierre (prom.)</th></tr></thead>
                        <tbody>
                          {d.backlog.porAsistente.map((a) => (
                            <tr key={`${a.coordinador}|${a.asistente}`}>
                              <td>{a.asistente}<br /><span className="suave">{a.coordinador}</span></td>
                              <td>{a.abiertos}</td><td>{a.porRepuesto}</td><td><strong>{a.backlog}</strong></td><td>{a.asignados}</td><td>{a.cerrados}</td>
                              <td className={a.pctSolucion != null && a.pctSolucion < 90 ? "texto-alerta" : ""}>{num(a.pctSolucion, " %")}</td><td>{num(a.horasCierre, " h")}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </>
                  )}
                </section>
              </>
            )}

            {pestana === "com" && (
              <>
                <section className="tarjeta">
                  <h2>Compras</h2>
                  <div className="cifras">
                    <Cifra valor={d.compras.registradas} anterior={ant.compras.registradas} texto="solicitudes registradas" />
                    <Cifra valor={d.compras.renovacion} anterior={ant.compras.renovacion} texto="de renovación por obsolescencia" />
                    <Cifra valor={d.compras.recibidos} anterior={ant.compras.recibidos} texto="equipos recibidos" />
                    <Cifra valor={d.compras.entregados} anterior={ant.compras.entregados} texto="equipos entregados" />
                    <Cifra valor={d.compras.actasPendientes} texto="actas pendientes" />
                  </div>
                </section>
                <section className="tarjeta">
                  <h2>Activos</h2>
                  <div className="cifras">
                    <Cifra valor={d.activos.entradas} anterior={ant.activos.entradas} texto="entradas" />
                    <Cifra valor={d.activos.asignaciones} anterior={ant.activos.asignaciones} texto="asignaciones" />
                    <Cifra valor={d.activos.traslados} anterior={ant.activos.traslados} texto="traslados" />
                    <Cifra valor={d.activos.reparaciones} anterior={ant.activos.reparaciones} texto="a reparación" />
                    <Cifra valor={d.activos.retiros} anterior={ant.activos.retiros} texto="retiros" />
                  </div>
                </section>
              </>
            )}
          </>
        )}
      </main>
    </>
  );
}
