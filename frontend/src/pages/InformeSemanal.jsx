import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import { descargarExcel } from "../lib/excel.js";
import Encabezado from "../components/Encabezado.jsx";

// "2026-10-26" -> fecha local (sin correrse un día por la zona horaria)
const local = (texto) => {
  const [a, m, d] = texto.split("-").map(Number);
  return new Date(a, m - 1, d);
};
const diaLargo = (texto) => local(texto).toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "short" });
const diaCorto = (texto) => local(texto).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" });
const cuando = (v) => new Date(v).toLocaleString("es-CO", { dateStyle: "short", timeStyle: "short" });

export default function InformeSemanal() {
  const [fecha, setFecha] = useState("");
  const [informe, setInforme] = useState(null);
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);
  const [exportando, setExportando] = useState(false);

  async function cargar(dia) {
    if (!dia) return setError("Elija un día de la semana");
    setCargando(true);
    setError("");
    try {
      setInforme(await api(`/pos/informe-semanal?semana=${dia}`));
    } catch (err) {
      setInforme(null);
      setError(err.message);
    } finally {
      setCargando(false);
    }
  }

  // Al entrar, abre la semana del último corte
  useEffect(() => {
    api("/pos/informe-semanal/ultima")
      .then(({ semana }) => { setFecha(semana); cargar(semana); })
      .catch((err) => setError(err.message));
  }, []);

  async function exportar() {
    const i = informe;
    const r = i.resumen;
    setExportando(true);
    try {
      await descargarExcel(`informe-pos-${i.semana.desde}.xlsx`, [
        {
          nombre: "Resumen",
          columnas: [
            { titulo: "Dato", ancho: 42, valor: (f) => f[0] },
            { titulo: "Valor", ancho: 30, valor: (f) => f[1] },
          ],
          filas: [
            ["Semana", `${diaCorto(i.semana.desde)} a ${diaCorto(i.semana.hasta)}`],
            ["Estado del informe", i.incompleto ? "Incompleto" : "Completo"],
            ["Días sin corte", i.sinCorte.map(diaCorto).join(", ") || "Ninguno"],
            ["Cortes cargados", i.cortes],
            ["POS con falla en la semana (total)", r.total],
            ["Nuevos en la semana", r.nuevos],
            ["Venían de semanas anteriores", r.venianDeAntes],
            ["Recuperados en la semana", r.recuperados],
            ["Siguen en falla al cierre", r.siguenEnFalla],
            ["Siguen en falla con 9 días o más", r.criticos],
            ["Promedio diario de POS en falla", r.promedioDiario],
            ["Máximo diario", r.maximoDiario ? `${r.maximoDiario.enFalla} (${diaCorto(r.maximoDiario.fecha)})` : ""],
            ["Tiendas en CT con POS en falla", r.tiendasTemporales],
            ["Generado", new Date()],
          ],
        },
        {
          nombre: "Por día",
          columnas: [
            { titulo: "Día", ancho: 24, valor: (d) => diaLargo(d.fecha) },
            { titulo: "Cortes", ancho: 10, valor: (d) => d.cortes },
            { titulo: "POS en falla (último corte del día)", ancho: 34, valor: (d) => d.enFalla ?? "Sin corte" },
          ],
          filas: i.porDia,
        },
        {
          nombre: "Por coordinador",
          columnas: [
            { titulo: "Coordinador", ancho: 30, valor: (c) => c.coordinador },
            { titulo: "Total", ancho: 10, valor: (c) => c.total },
            { titulo: "Siguen en falla", ancho: 16, valor: (c) => c.siguen },
            { titulo: "Recuperados", ancho: 14, valor: (c) => c.recuperados },
            { titulo: "9 días o más", ancho: 14, valor: (c) => c.criticos },
            { titulo: "Promedio de días", ancho: 18, valor: (c) => c.promedioDias },
          ],
          filas: i.porCoordinador,
        },
        {
          nombre: "Detalle",
          columnas: [
            { titulo: "Tienda", ancho: 12, valor: (d) => d.tienda },
            { titulo: "Nombre", ancho: 28, valor: (d) => d.nombreTienda },
            { titulo: "Regional", ancho: 10, valor: (d) => d.regional },
            { titulo: "Coordinador", ancho: 26, valor: (d) => d.coordinador },
            { titulo: "POS", ancho: 6, valor: (d) => d.pos },
            { titulo: "Estado", ancho: 12, valor: (d) => d.estadoMonitoreo },
            { titulo: "Tienda CT", ancho: 10, valor: (d) => (d.tiendaTemporal ? "Sí" : "No") },
            { titulo: "En falla desde", ancho: 18, valor: (d) => new Date(d.desde) },
            { titulo: "Recuperado", ancho: 18, valor: (d) => (d.recuperadaEn ? new Date(d.recuperadaEn) : "Sigue en falla") },
            { titulo: "Días", ancho: 8, valor: (d) => d.dias },
            { titulo: "Causa", ancho: 28, valor: (d) => d.causa },
            { titulo: "Ticket", ancho: 14, valor: (d) => d.ticket },
          ],
          filas: i.detalle,
        },
      ]);
    } catch (err) {
      setError(`No se pudo exportar: ${err.message}`);
    } finally {
      setExportando(false);
    }
  }

  const r = informe?.resumen;

  return (
    <>
      <Encabezado />
      <main className="contenido">
        <Link to="/" className="volver">← Inicio</Link>
        <div className="titulo-con-accion">
          <h1>Informe semanal de POS</h1>
          {informe && (
            <button className="secundario" onClick={exportar} disabled={exportando}>
              {exportando ? "Exportando…" : "Exportar a Excel"}
            </button>
          )}
        </div>
        <p className="suave">Un solo total, calculado por ITOM con los cortes guardados de lunes a domingo.</p>

        <form className="buscador" onSubmit={(e) => { e.preventDefault(); cargar(fecha); }}>
          <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} aria-label="Cualquier día de la semana" />
          <button disabled={cargando}>{cargando ? "Calculando…" : "Ver informe"}</button>
        </form>
        {error && <p className="error">{error}</p>}

        {informe && (
          <>
            <h2 className="semana">
              Semana del {diaCorto(informe.semana.desde)} al {diaCorto(informe.semana.hasta)}
              <small>{informe.cortes} {informe.cortes === 1 ? "corte" : "cortes"} en la semana</small>
            </h2>
            {informe.incompleto && (
              <p className="aviso-incompleto">
                Informe incompleto.{" "}
                {informe.enCurso && "La semana todavía no termina. "}
                {informe.sinCorte.length > 0 && `Días sin corte: ${informe.sinCorte.map(diaLargo).join(", ")}.`}
              </p>
            )}

            <section className="tarjeta indicadores">
              <div className="cifras-principales">
                <div><strong>{r.total}</strong><span>POS con falla en la semana</span></div>
                <div><strong>{r.nuevos}</strong><span>Nuevos</span></div>
                <div><strong>{r.venianDeAntes}</strong><span>Venían de antes</span></div>
                <div><strong>{r.recuperados}</strong><span>Recuperados</span></div>
                <div><strong>{r.siguenEnFalla}</strong><span>Siguen en falla al cierre</span></div>
              </div>
              <div className="cifras-secundarias">
                <div><strong>{r.criticos}</strong><span>Siguen con 9 días o más</span></div>
                <div><strong>{r.promedioDiario}</strong><span>Promedio diario en falla</span></div>
                <div>
                  <strong>{r.maximoDiario?.enFalla ?? 0}</strong>
                  <span>Máximo diario{r.maximoDiario && <small>{diaLargo(r.maximoDiario.fecha)}</small>}</span>
                </div>
                <div><strong>{r.tiendasTemporales}</strong><span>Tiendas en CT (revisar BCT)</span></div>
              </div>
            </section>

            <div className="dos-columnas">
              <section className="tarjeta tabla-contenedor">
                <h3 className="titulo-tabla">Por día</h3>
                <table className="tabla fija">
                  <thead><tr><th>Día</th><th>Cortes</th><th>En falla</th></tr></thead>
                  <tbody>
                    {informe.porDia.map((d) => (
                      <tr key={d.fecha}>
                        <td>{diaLargo(d.fecha)}</td>
                        <td>{d.cortes}</td>
                        <td>{d.enFalla ?? <span className="suave">Sin corte</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              <section className="tarjeta tabla-contenedor">
                <h3 className="titulo-tabla">Por coordinador</h3>
                {informe.porCoordinador.length === 0 ? (
                  <p className="nota suave">Sin POS en falla en la semana.</p>
                ) : (
                  <table className="tabla fija">
                    <thead><tr><th>Coordinador</th><th>Total</th><th>Siguen</th><th>9+ días</th><th>Prom. días</th></tr></thead>
                    <tbody>
                      {informe.porCoordinador.map((c) => (
                        <tr key={c.coordinador}>
                          <td>{c.coordinador}</td><td>{c.total}</td><td>{c.siguen}</td><td>{c.criticos}</td><td>{c.promedioDias}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>
            </div>

            <section className="tarjeta tabla-contenedor">
              <h3 className="titulo-tabla">Detalle ({informe.detalle.length})</h3>
              {informe.detalle.length === 0 ? (
                <p className="nota suave">Sin POS en falla en la semana.</p>
              ) : (
                <table className="tabla fija">
                  <thead>
                    <tr><th>Tienda</th><th>POS</th><th>Coordinador</th><th>Desde</th><th>Recuperado</th><th>Días</th><th>Causa</th></tr>
                  </thead>
                  <tbody>
                    {informe.detalle.map((d) => (
                      <tr key={`${d.tienda}-${d.pos}-${d.desde}`} className={d.sigueEnFalla && d.dias >= 9 ? "critica-informe" : ""}>
                        <td>
                          {d.tienda} · {d.nombreTienda}
                          {d.tiendaTemporal && <span className="alerta" title="En BCT figura cerrada temporalmente (CT)">⚠ CT</span>}
                        </td>
                        <td>{d.pos}</td>
                        <td>{d.coordinador}</td>
                        <td>{cuando(d.desde)}</td>
                        <td>{d.recuperadaEn ? cuando(d.recuperadaEn) : <span className="suave">Sigue en falla</span>}</td>
                        <td><strong>{d.dias}</strong></td>
                        <td>{d.causa ?? <span className="suave">Sin registrar</span>}{d.ticket && <small className="suave"> · {d.ticket}</small>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </>
        )}
      </main>
    </>
  );
}