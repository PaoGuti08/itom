import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import { dibujarGrafica, anchoGrafica } from "../lib/grafica.js";
import Encabezado from "../components/Encabezado.jsx";

// Informe diario de POS: el indicador de indisponibilidad del corte elegido en gráficas, tablas y semáforos.
// El primer corte del día es el informe de la mañana; los siguientes, el de la tarde (comparado con la mañana).
const cuando = (v) => new Date(v).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" });
const fechaCorta = (v) => new Date(v).toLocaleDateString("es-CO", { day: "2-digit", month: "short" });
const pct = (v) => (v == null ? "Sin dato" : `${v.toLocaleString("es-CO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %`);
const DIAS_CRITICOS = 9;
// Texto con mayúscula inicial; "sin observación", "ticket no reportado" y "sin responsable" van en gris
const SIN_DATO = ["sin observación", "ticket no reportado", "sin responsable"];
const Dato = ({ v }) => {
  const texto = String(v ?? "");
  const bonito = texto.charAt(0).toUpperCase() + texto.slice(1);
  return SIN_DATO.includes(texto) ? <span className="suave">{bonito}</span> : bonito;
};

// Semáforo del % inoperativo: verde si cumple la meta de disponibilidad (≥ 98 %), amarillo hasta 5 %, rojo más
const semaforo = (p) => (p == null ? "gris" : p <= 2 ? "verde" : p <= 5 ? "amarillo" : "rojo");
const Capsula = ({ color, children }) => <span className={`capsula capsula-${color}`}>{children}</span>;

// Indicador grande en cápsula: valor, nombre y una línea de apoyo
const Indicador = ({ color, valor, nombre, apoyo }) => (
  <div className={`indicador indicador-${color}`}>
    <span className="punto" aria-hidden="true" />
    <strong>{valor}</strong>
    <span>{nombre}</span>
    {apoyo && <small>{apoyo}</small>}
  </div>
);

// Tabla de puestos, inoperativos y % con su semáforo
function TablaIndicador({ titulo, filas, total, campo }) {
  return (
    <section className="tarjeta tabla-contenedor">
      <h2 className="titulo-tabla">{titulo}</h2>
      <table className="tabla">
        <thead><tr><th>{campo === "coordinador" ? "Coordinador" : "Regional"}</th><th className="num">Puestos POS</th><th className="num">Inoperativos</th><th>% inoperativo</th></tr></thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f[campo]}>
              <td>{f[campo]}</td><td className="num">{f.puestos}</td><td className="num">{f.inoperativos}</td>
              <td><Capsula color={semaforo(f.porcentaje)}>{pct(f.porcentaje)}</Capsula></td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr><td>Total</td><td className="num">{total.puestos}</td><td className="num">{total.inoperativos}</td><td><Capsula color={semaforo(total.porcentaje)}>{pct(total.porcentaje)}</Capsula></td></tr>
        </tfoot>
      </table>
    </section>
  );
}

export default function EnviarInforme() {
  const [cortes, setCortes] = useState([]);
  const [corteId, setCorteId] = useState("");
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState("");
  const lienzoManana = useRef(null);
  const lienzoTarde = useRef(null);

  // Lista de cortes; se elige el último
  useEffect(() => {
    api("/pos/cortes")
      .then((c) => {
        setCortes(c);
        if (c.length) setCorteId(String(c[0].id));
      })
      .catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    if (!corteId) return;
    setDatos(null);
    setError("");
    api(`/pos/correo/${corteId}`).then(setDatos).catch((err) => setError(err.message));
  }, [corteId]);

  // Gráficas de las mañanas y de las tardes
  useEffect(() => {
    if (datos?.graficaManana?.barras.length && lienzoManana.current) dibujarGrafica(lienzoManana.current, datos.graficaManana, "POS defectuosas cada mañana");
    if (datos?.graficaTarde?.barras.length && lienzoTarde.current) dibujarGrafica(lienzoTarde.current, datos.graficaTarde, "POS defectuosas cada tarde");
  }, [datos]);

  const t = datos?.total;
  const criticos = datos ? datos.detalle.filter((d) => d.dias >= DIAS_CRITICOS).length : 0;
  const esTarde = datos?.tipo === "tarde";

  return (
    <>
      <Encabezado />
      <main className="contenido ancho informe-diario">
        <Link to="/pos" className="volver">← POS en falla</Link>
        <div className="titulo-con-accion">
          <div>
            <h1>Informe diario de POS</h1>
            {datos && <p className="suave">{esTarde ? "Informe de la tarde, comparado con el corte de la mañana" : "Informe de la mañana"} · Corte del {cuando(datos.corte.fechaHora)}</p>}
          </div>
          {cortes.length > 0 && (
            <label className="opcion selector-corte" title="Corte de monitoreo">
              {/* Calendario con reloj: fecha y hora del corte */}
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 10V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h6" />
                <path d="M16 2v4M8 2v4M3 10h18" />
                <circle cx="17.5" cy="17.5" r="4.5" />
                <path d="M17.5 15.5v2l1.3 1.3" />
              </svg>
              <select aria-label="Corte" value={corteId} onChange={(e) => setCorteId(e.target.value)}>
                {cortes.map((c) => <option key={c.id} value={c.id}>{cuando(c.fechaHora)}</option>)}
              </select>
            </label>
          )}
        </div>

        {cortes.length === 0 && !error && <p className="suave">Aún no se ha cargado ningún corte.</p>}
        {error && <p className="error">{error}</p>}
        {cortes.length > 0 && !datos && !error && <p className="suave">Calculando…</p>}

        {datos && (
          <>
            {datos.tiendasSinPuestos > 0 && (
              <p className="aviso-incompleto">
                {datos.tiendasSinPuestos} tienda(s) activas no tienen puestos POS, así que el % inoperativo puede quedar alto. <Link to="/pos/bct">Carga el maestro de BCT</Link>.
              </p>
            )}

            <div className="indicadores">
              <Indicador color={semaforo(t.porcentaje)} valor={pct(t.porcentaje)} nombre="Inoperativo" apoyo="Meta: ≤ 2 % (98 % disponible)" />
              <Indicador color={t.inoperativos === 0 ? "verde" : "azul"} valor={t.inoperativos} nombre={`POS en falla de ${t.puestos} puestos`}
                apoyo={esTarde ? `En la mañana: ${t.manana} (${t.diferencia > 0 ? `${t.diferencia} menos` : t.diferencia < 0 ? `${-t.diferencia} más` : "igual"})` : "Defective y Offline"} />
              <Indicador color={criticos ? "rojo" : "verde"} valor={criticos} nombre={`Con ${DIAS_CRITICOS} días o más`} apoyo={criticos ? "Requieren seguimiento" : "Ninguna vencida"} />
              {esTarde && <Indicador color={t.tasaSolucion == null ? "gris" : t.tasaSolucion >= 50 ? "verde" : t.tasaSolucion >= 30 ? "amarillo" : "rojo"} valor={t.tasaSolucion == null ? "Sin dato" : `${t.tasaSolucion.toLocaleString("es-CO")} %`} nombre="Tasa de solución" apoyo={`${t.solucionadas} solucionadas de ${t.manana} de la mañana`} />}
              <Indicador color="azul" valor={datos.porCoordinador.filter((c) => semaforo(c.porcentaje) === "verde").length + " de " + datos.porCoordinador.length} nombre="Coordinadores en meta" apoyo="Con % inoperativo ≤ 2 %" />
            </div>

            <div className="informe-columnas">
              {[["Mañanas (9 a. m.)", datos.graficaManana, lienzoManana], ["Tardes (4 p. m.)", datos.graficaTarde, lienzoTarde]].map(([nombre, g, ref]) => (
                <section key={nombre} className="tarjeta grafica-informe">
                  {g?.barras.length ? <canvas ref={ref} style={{ width: anchoGrafica(g.barras.length) }} /> : <p className="nota suave">Aún no hay cortes de {nombre.toLowerCase()} para la gráfica.</p>}
                </section>
              ))}
            </div>

            {esTarde ? (
              <section className="tarjeta tabla-contenedor">
                <h2 className="titulo-tabla">Por coordinador: mañana frente a tarde</h2>
                <table className="tabla tabla-tarde">
                  <thead>
                    <tr className="grupo">
                      <th rowSpan={2}>Coordinador</th><th rowSpan={2} className="num">Puestos POS</th>
                      <th className="grupo-manana">☀ Mañana (9 a. m.)</th>
                      <th colSpan={5} className="grupo-tarde">☾ Tarde (4 p. m.)</th>
                      <th rowSpan={2}>Diferencia</th><th rowSpan={2}>Tasa de solución</th>
                    </tr>
                    <tr>
                      <th className="num grupo-manana">Inoperativas</th>
                      <th className="num">Solucionadas</th><th className="num">Ya en la mañana</th><th className="num">Nuevas</th><th className="num">Inoperativas</th><th>% inoperativo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...datos.porCoordinador, { ...t, coordinador: "Total", total: true }].map((c) => {
                      const fila = (
                        <>
                          <td>{c.coordinador}</td><td className="num">{c.puestos}</td><td className="num grupo-manana">{c.manana}</td>
                          <td className="num">{c.solucionadas}</td><td className="num">{c.yaEnManana}</td><td className="num">{c.nuevas}</td><td className="num">{c.inoperativos}</td>
                          <td><Capsula color={semaforo(c.porcentaje)}>{pct(c.porcentaje)}</Capsula></td>
                          <td><Capsula color={c.diferencia > 0 ? "verde" : c.diferencia < 0 ? "rojo" : "gris"}>{c.diferencia > 0 ? `▼ ${c.diferencia}` : c.diferencia < 0 ? `▲ ${-c.diferencia}` : "Igual"}</Capsula></td>
                          <td><Capsula color={c.tasaSolucion == null ? "gris" : c.tasaSolucion >= 50 ? "verde" : c.tasaSolucion >= 30 ? "amarillo" : "rojo"}>{c.tasaSolucion == null ? "Sin dato" : `${c.tasaSolucion.toLocaleString("es-CO")} %`}</Capsula></td>
                        </>
                      );
                      return <tr key={c.coordinador} className={c.total ? "fila-total" : ""}>{fila}</tr>;
                    })}
                  </tbody>
                </table>
              </section>
            ) : (
              <TablaIndicador titulo="Por coordinador" filas={datos.porCoordinador} total={t} campo="coordinador" />
            )}

            <TablaIndicador titulo="Por regional" filas={datos.porRegional} total={t} campo="regional" />

            <section className="tarjeta tabla-contenedor">
              <h2 className="titulo-tabla">Detalle de POS en falla</h2>
              {datos.detalle.length === 0 ? <p className="nota suave">No hay POS defectuosas ni offline en este corte.</p> : (
                <table className="tabla">
                  <thead><tr><th>Tienda</th><th className="num">POS</th><th>Estado</th><th>Desde</th><th>Días</th><th>Coordinador</th><th>Observaciones</th><th>Ticket</th><th>Responsable</th></tr></thead>
                  <tbody>
                    {datos.detalle.map((d) => (
                      <tr key={`${d.host}-${d.pos}`}>
                        <td>{d.host}</td><td className="num">{d.pos}</td>
                        <td><span className={`estado ${d.estado === "Offline" ? "estado-retirado" : "estado-en_reparacion"}`}>{d.estado}</span></td>
                        <td>{fechaCorta(d.desde)}</td>
                        <td><Capsula color={d.dias >= DIAS_CRITICOS ? "rojo" : d.dias >= 3 ? "amarillo" : "verde"}>{d.dias}</Capsula></td>
                        <td>{d.coordinador}</td><td className="envolver"><Dato v={d.observaciones} /></td><td><Dato v={d.ticket} /></td><td><Dato v={d.responsable} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
            <div className="nota-semaforo suave">
              <div><span className="etiqueta-semaforo">% inoperativo</span> <Capsula color="verde">≤ 2 %</Capsula> <Capsula color="amarillo">2 a 5 %</Capsula> <Capsula color="rojo">Más de 5 %</Capsula></div>
              {esTarde && <div><span className="etiqueta-semaforo">Tasa de solución</span> <Capsula color="verde">50 % o más</Capsula> <Capsula color="amarillo">30 a 49 %</Capsula> <Capsula color="rojo">Menos de 30 %</Capsula></div>}
              <div><span className="etiqueta-semaforo">Días en falla</span> <Capsula color="verde">0 a 2</Capsula> <Capsula color="amarillo">3 a 8</Capsula> <Capsula color="rojo">{DIAS_CRITICOS} o más</Capsula></div>
            </div>
          </>
        )}
      </main>
    </>
  );
}
