import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api.js";
import Encabezado from "../components/Encabezado.jsx";
import { ENLACES, ESTADOS_SERVICIO, ESTADOS_CASO, duracion } from "./Conectividad.jsx";

const ESTADOS = { AC: "Activa", CT: "Cerrada temporalmente", CE: "Cerrada" };
const ESTADO_ACTIVO = { bodega: "En bodega", asignado: "Asignado", en_reparacion: "En reparación", retirado: "Retirado" };
// aaaa-mm-dd → dd/mm/aaaa, sin correrla por la zona horaria
const dia = (v) => (v ? v.slice(0, 10).split("-").reverse().join("/") : "—");
const hoy = () => new Date().toLocaleDateString("en-CA");
const o = (v) => v ?? "—";

// Una fila de "Datos de la tienda": etiqueta a la izquierda, valor a la derecha
const Dato = ({ titulo, children }) => (
  <>
    <dt>{titulo}</dt>
    <dd>{children}</dd>
  </>
);

export default function FichaTienda() {
  const { id } = useParams();
  const [t, setT] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setT(null);
    api(`/consulta-tiendas/${id}`).then(setT).catch((err) => setError(err.message));
  }, [id]);

  const mapa = t && t.latitud != null ? `https://www.google.com/maps?q=${t.latitud},${t.longitud}` : null;
  const lugar = t ? [t.municipio, t.barrio].filter(Boolean).join(" · ") : "";

  return (
    <>
      <Encabezado />
      <main className="contenido ancho">
        <p className="miga"><Link to="/consulta-tiendas">Tiendas</Link> › Ficha de la tienda</p>
        {error && <p className="error">{error}</p>}
        {!t && !error && <p className="nota suave">Cargando…</p>}

        {t && (
          <>
            <div className="ficha-titulo">
              <h1>{t.codigo} · {t.nombre}</h1>
              <span className={`estado-tienda ${t.estado}`}>{t.estado} · {ESTADOS[t.estado]}</span>
            </div>
            <p className="suave ficha-sub">Regional {t.regional} · Centro {t.centro} · Cliente SAP {t.cliente}</p>

            <section className="tarjeta ficha-bloque">
              <div className="ficha-cabeza">
                <h2>Datos de la tienda</h2>
                <span className="suave">
                  TiendasSAP {t.ultimaSap ? dia(t.ultimaSap) : "sin cargar"} · BCT {t.ultimaBct ? dia(t.ultimaBct) : "sin cargar"}
                </span>
              </div>
              <div className="ficha-datos">
                <dl>
                  <Dato titulo="Dirección">{o(t.direccion)}</Dato>
                  <Dato titulo="Municipio / barrio">{lugar || "—"}</Dato>
                  <Dato titulo="Coordenadas">
                    {mapa ? <>{t.latitud}, {t.longitud} · <a href={mapa} target="_blank" rel="noreferrer">Ver en mapa</a></> : "—"}
                  </Dato>
                  {t.cierre && <Dato titulo="Cierre">{dia(t.cierre)}</Dato>}
                </dl>
                <dl>
                  <Dato titulo="Gerente de ventas">{o(t.gerente)}</Dato>
                  <Dato titulo="Jefe de zona">{o(t.jefeZona)}</Dato>
                  <Dato titulo="Puestos POS">
                    {o(t.puestos)}
                    {t.posEnFalla > 0 && <> · <Link to="/pos">{t.posEnFalla} en falla</Link></>}
                  </Dato>
                  {t.apertura && <Dato titulo="Apertura">{dia(t.apertura)}</Dato>}
                </dl>
              </div>
            </section>

            <div className="ficha-dos">
              <Canales codigo={t.codigo} />

              <section className="tarjeta ficha-bloque">
                <div className="ficha-cabeza">
                  <h2>Activos en la tienda</h2>
                  <span className="suave">{t.activos.length} {t.activos.length === 1 ? "activo" : "activos"}</span>
                </div>
                {t.activos.length === 0 ? (
                  <p className="nota suave">No hay activos asignados a esta tienda.</p>
                ) : (
                  <>
                    <div className="ficha-chips">
                      {Object.entries(t.porTipo).map(([tipo, n]) => <span key={tipo} className="chip">{tipo} {n}</span>)}
                    </div>
                    <div className="ficha-scroll">
                      <table className="tabla compacta">
                        <thead><tr><th>Serial</th><th>Tipo</th><th>Estado</th><th>Garantía</th></tr></thead>
                        <tbody>
                          {t.activos.map((a) => (
                            <tr key={a.id}>
                              <td><Link to={`/activos/${a.id}`}>{a.serial}</Link></td>
                              <td>{a.tipo}</td>
                              <td>{ESTADO_ACTIVO[a.estado] ?? a.estado}</td>
                              <td>{!a.garantia ? "—" : a.garantia < hoy() ? <span className="texto-alerta">Vencida</span> : dia(a.garantia)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </section>
            </div>

            <section className="tarjeta ficha-bloque">
              <div className="ficha-cabeza">
                <h2>Historial</h2>
                <span className="suave">Últimos cambios</span>
              </div>
              {t.historial.length === 0 ? (
                <p className="nota suave">Aún no hay cambios registrados.</p>
              ) : (
                <table className="tabla compacta">
                  <thead><tr><th>Fecha</th><th>Qué cambió</th><th>Antes</th><th>Después</th><th>Origen</th></tr></thead>
                  <tbody>
                    {t.historial.map((h, i) => (
                      <tr key={i}>
                        <td className="sin-corte">{dia(h.fecha)}</td>
                        <td>{h.que}</td>
                        <td>{o(h.antes)}</td>
                        <td>{o(h.despues)}</td>
                        <td>{h.origen}</td>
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
// Canales de internet de la tienda (RF13) y sus casos abiertos (RF14). Quien no consulta Conectividad no ve este bloque con datos.
function Canales({ codigo }) {
  const [datos, setDatos] = useState(null);
  useEffect(() => {
    const q = `tienda=${encodeURIComponent(codigo)}`;
    Promise.all([api(`/conectividad/servicios?${q}`), api(`/conectividad/casos?abiertos=si&${q}`)])
      .then(([servicios, casos]) => setDatos({ servicios, casos }))
      .catch(() => setDatos({ servicios: [], casos: [], sinPermiso: true }));
  }, [codigo]);

  return (
    <section className="tarjeta ficha-bloque">
      <div className="ficha-cabeza">
        <h2>Canales de internet</h2>
        {datos && !datos.sinPermiso && <Link to={`/conectividad?vista=casos`} className="suave">{datos.casos.length} {datos.casos.length === 1 ? "caso abierto" : "casos abiertos"}</Link>}
      </div>
      {!datos ? <p className="nota suave">Cargando…</p> : datos.sinPermiso ? (
        <p className="nota suave">Su rol no consulta Conectividad.</p>
      ) : datos.servicios.length === 0 ? (
        <p className="nota suave">La tienda no tiene servicios de conectividad registrados.</p>
      ) : (
        <table className="tabla compacta">
          <thead><tr><th>Operador</th><th>Código</th><th>Enlace</th><th>Estado</th></tr></thead>
          <tbody>
            {datos.servicios.map((s) => (
              <tr key={s.id}><td>{s.operador}</td><td className="mono">{s.idOperador}</td><td>{ENLACES[s.tipoEnlace]}</td><td>{ESTADOS_SERVICIO[s.estado]}</td></tr>
            ))}
          </tbody>
        </table>
      )}
      {datos?.casos.map((c) => (
        <p key={c.id} className="nota">
          <span className="texto-alerta">{c.ticket}</span> · {c.tipoFalla ?? "Falla"} · {ESTADOS_CASO[c.estado]} · {duracion(c.minutos)} sin servicio
        </p>
      ))}
    </section>
  );
}
