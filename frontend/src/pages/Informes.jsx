import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import { fecha, hoy } from "../formato.js";
import { descargarExcel } from "../lib/excel.js";
import Encabezado from "../components/Encabezado.jsx";

// CU12 Portal de Informes (RF15, RF16, RF17): POS, Conectividad, Compras y Activos de la semana, el mes o el año,
// y el consolidado de Operaciones TI frente al período anterior. Todo se calcula con los datos de ITOM.
const TIPOS = [["semanal", "Semanal"], ["mensual", "Mensual"], ["anual", "Anual"]];
const PESTANAS = [["ops", "Operaciones TI"], ["pos", "POS"], ["con", "Conectividad"], ["com", "Compras y Activos"]];
const num = (v, u = "") => (v == null ? "Sin dato" : `${Number(v).toLocaleString("es-CO")}${u}`);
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
  const [tipo, setTipo] = useState("mensual");
  const [dia, setDia] = useState(hoy());
  const [pestana, setPestana] = useState("ops");
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setDatos(null);
    setError("");
    api(`/informes?tipo=${tipo}&fecha=${dia}`).then(setDatos).catch((err) => setError(err.message));
  }, [tipo, dia]);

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
      <main className="contenido ancho">
        <Link to="/" className="volver">← Inicio</Link>
        <div className="titulo-con-accion">
          <h1>Portal de Informes</h1>
          <button type="button" className="secundario" onClick={exportar} disabled={!d}>Exportar a Excel</button>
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
        <div className="pestanas">
          {PESTANAS.map(([k, t]) => (
            <button key={k} type="button" className={`enlace pestana${pestana === k ? " activa" : ""}`} onClick={() => setPestana(k)}>{t}</button>
          ))}
        </div>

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
