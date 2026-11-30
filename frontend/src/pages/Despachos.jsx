import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { ORIGENES, fecha } from "../formato.js";
import Encabezado from "../components/Encabezado.jsx";
import { useSesion } from "../sesion.jsx";

export default function Despachos() {
  const [soloPendientes, setSoloPendientes] = useState(true);
  const [despachos, setDespachos] = useState(null);
  const [error, setError] = useState("");
  const { usuario } = useSesion();
  const { state } = useLocation();
  const navigate = useNavigate();

  function filtrar(pendientes) {
    setSoloPendientes(pendientes);
    setDespachos(null);
  }

  useEffect(() => {
    api(`/despachos${soloPendientes ? "?pendientes=1" : ""}`)
      .then(setDespachos)
      .catch((err) => setError(err.message));
  }, [soloPendientes]);

  return (
    <>
      <Encabezado />
      <main className="contenido">
        <Link to="/" className="volver">← Inicio</Link>
        <div className="titulo-con-accion">
          <h1>Despachos</h1>
          {usuario.rol === "gestor" && <Link to="/despachos/nuevo" className="boton">Registrar despachos</Link>}
        </div>
        {state?.aviso && <p className="aviso-ok">{state.aviso}</p>}

        <div className="opciones">
          <label className="opcion">
            <input type="radio" checked={soloPendientes} onChange={() => filtrar(true)} /> En camino
          </label>
          <label className="opcion">
            <input type="radio" checked={!soloPendientes} onChange={() => filtrar(false)} /> Todos
          </label>
        </div>

        {error && <p className="error">{error}</p>}
        <section className="tarjeta tabla-contenedor">
          {!despachos ? (
            <p className="nota suave">Cargando…</p>
          ) : despachos.length === 0 ? (
            <p className="nota suave">{soloPendientes ? "No hay despachos en camino." : "Aún no hay despachos."}</p>
          ) : (
            <table className="tabla">
              <thead>
                <tr><th>Fecha de despacho</th><th>Regional</th><th>Guía</th><th>Origen</th><th>Equipos</th><th>Pendientes</th></tr>
              </thead>
              <tbody>
                {despachos.map((d) => {
                  const total = Object.values(d.conteo).reduce((a, b) => a + b, 0);
                  const novedades = d.conteo.danado + d.conteo.faltante;
                  return (
                    <tr key={d.id} onClick={() => navigate(`/despachos/${d.id}`)}>
                      <td>{fecha(d.fechaDespacho)}</td>
                      <td>{d.regional.abreviacion}</td>
                      <td className="mono">{d.guia}</td>
                      <td>{ORIGENES[d.origen]}</td>
                      <td>{total}</td>
                      <td>
                        {/* "Completo" solo si todo llegó bien; con daños o faltantes queda la novedad */}
                        {d.conteo.pendiente > 0
                          ? <span className="estado estado-en_reparacion">{d.conteo.pendiente} por recibir</span>
                          : novedades === 0 && <span className="estado estado-asignado">Completo</span>}
                        {novedades > 0 && <span className="estado estado-retirado">{novedades} con novedad</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
      </main>
    </>
  );
}