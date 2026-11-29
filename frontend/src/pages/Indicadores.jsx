import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import { ESTADOS } from "../formato.js";
import Encabezado from "../components/Encabezado.jsx";

// CU11 Tablero de indicadores (RF15), versión básica: lo que ITOM calcula con su propia base.
const fechaHora = (v) =>
  new Date(v).toLocaleString("es-CO", { day: "2-digit", month: "short", hour: "numeric", minute: "2-digit", timeZone: "America/Bogota" });

export default function Indicadores() {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api("/indicadores").then(setDatos).catch((err) => setError(err.message));
  }, []);

  return (
    <>
      <Encabezado />
      <main className="contenido">
        <Link to="/" className="volver">← Inicio</Link>
        <h1>Tablero de indicadores</h1>
        <p className="suave">
          Calculados en vivo con los datos de ITOM{datos ? ` · alcance: ${datos.alcance}` : ""}. Los tiempos de trabajo
          (I1 a I3) se miden en la validación del proyecto.
        </p>
        {error && <p className="error">{error}</p>}
        {!datos ? (
          !error && <p className="suave">Calculando…</p>
        ) : (
          <>
            <section className="tarjeta tabla-contenedor">
              <table className="tabla fija">
                <thead>
                  <tr><th>Indicador</th><th>Valor actual</th><th>Meta</th><th>Línea base</th><th>Cómo se calcula hoy</th></tr>
                </thead>
                <tbody>
                  {datos.indicadores.map((i) => (
                    <tr key={i.id}>
                      <td><strong>{i.id.slice(0, 2)}</strong> {i.nombre}</td>
                      <td><strong>{i.valor === null ? "Sin datos" : `${i.valor.toLocaleString("es-CO")} %`}</strong></td>
                      <td>{i.meta}</td>
                      <td className="suave">{i.lineaBase}</td>
                      <td className="suave">{i.detalle}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section className="tarjeta">
              <h2>Activos</h2>
              <div className="cifras">
                <div><strong>{datos.activos.total}</strong><span>activos</span></div>
                {Object.entries(ESTADOS).map(([clave, texto]) => (
                  <div key={clave}><strong>{datos.activos.porEstado[clave] ?? 0}</strong><span>{texto.toLowerCase()}</span></div>
                ))}
                <div>
                  <strong>{datos.activos.candidatosRenovacion}</strong>
                  <span>candidatos a renovación</span>
                </div>
              </div>
            </section>

            <div className="ficha-dos">
              <section className="tarjeta">
                <h2>Compras</h2>
                <div className="cifras">
                  <div><strong>{datos.compras.abiertas}</strong><span>solicitudes en curso</span></div>
                  <div><strong>{datos.compras.renovacion}</strong><span>de renovación por obsolescencia</span></div>
                  <div><strong>{datos.compras.unidadesRecibidas} / {datos.compras.unidadesEnCompra}</strong><span>unidades recibidas de las compradas</span></div>
                  <div><strong>{datos.compras.unidadesEntregadas}</strong><span>entregadas</span></div>
                </div>
              </section>
              <section className="tarjeta">
                <h2>Conectividad</h2>
                <div className="cifras">
                  <div><strong>{datos.conectividad.casosAbiertos}</strong><span>casos abiertos</span></div>
                  <div><strong>{datos.conectividad.sinAvance}</strong><span>con más de 4 h sin avance</span></div>
                  <div><strong>{datos.conectividad.cerradosMes}</strong><span>cerrados este mes</span></div>
                  <div><strong>{datos.conectividad.minutosPromedio}</strong><span>minutos promedio de caída</span></div>
                </div>
              </section>
            </div>

            <section className="tarjeta tabla-contenedor">
              <h2 className="nota">POS en falla</h2>
              {!datos.pos.ultimoCorte ? (
                <p className="nota suave">Aún no hay cortes cargados.</p>
              ) : (
                <>
                  <div className="cifras">
                    <div><strong>{datos.pos.enFalla}</strong><span>en falla en el corte del {fechaHora(datos.pos.ultimoCorte)}</span></div>
                  </div>
                  <table className="tabla fija">
                    <thead><tr><th>Coordinador</th><th>POS en falla</th></tr></thead>
                    <tbody>
                      {datos.pos.porCoordinador.map((c) => (
                        <tr key={c.coordinador}><td>{c.coordinador}</td><td>{c.total}</td></tr>
                      ))}
                    </tbody>
                  </table>
                  <table className="tabla fija">
                    <thead><tr><th>Corte</th><th>POS en falla</th></tr></thead>
                    <tbody>
                      {datos.pos.serie.map((s) => (
                        <tr key={s.fecha}><td>{fechaHora(s.fecha)}</td><td>{s.enFalla}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
            </section>
          </>
        )}
      </main>
    </>
  );
}
