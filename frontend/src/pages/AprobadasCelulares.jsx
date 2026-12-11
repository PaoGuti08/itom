import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import Encabezado from "../components/Encabezado.jsx";
import Ayuda from "../components/Ayuda.jsx";
import { EstadoCelular } from "../lib/celulares.jsx";

// Solicitudes de celulares aprobadas, agrupadas por la revisión semanal en que entraron:
// el lunes, o el martes si ese lunes es festivo (no por mes, como las compras).
export default function AprobadasCelulares() {
  const navigate = useNavigate();
  const [grupos, setGrupos] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { api("/celulares/aprobadas").then(setGrupos).catch((e) => setError(e.message)); }, []);

  return (
    <>
      <Encabezado />
      <main className="contenido extra-ancho lista-celulares">
        <Link to="/celulares" className="volver">← Solicitudes de celulares</Link>
        <div className="titulo-pagina">
          <h1>Celulares aprobados<Ayuda texto="Cada grupo es una revisión: lo enviado hasta el domingo 11:59 p. m. se revisa el lunes, o el martes si el lunes es festivo." /></h1>
        </div>
        {error && <p className="error">{error}</p>}
        {!grupos ? <p className="suave">Cargando…</p> : grupos.length === 0 ? (
          <section className="tarjeta"><p className="nota suave">Aún no hay solicitudes aprobadas.</p></section>
        ) : grupos.map((g) => {
          const despachadas = g.solicitudes.filter((s) => s.estado === "despachada").length;
          return (
            <section key={g.fecha} className="tarjeta tabla-contenedor">
              <div className="titulo-con-accion encabezado-corte">
                <h2>{g.nombre}</h2>
                <span className="suave">{g.solicitudes.length} aprobadas · {despachadas} despachadas</span>
              </div>
              <table className="tabla">
                <thead><tr><th>Usuario</th><th>Tipo</th><th>Cargo</th><th>Regional</th><th>Ticket</th><th>Estado</th><th>Guía</th></tr></thead>
                <tbody>
                  {g.solicitudes.map((s) => (
                    <tr key={s.id} className="clic" onClick={() => navigate(`/celulares/${s.id}`)}>
                      <td>{s.usuarioCorreo}</td>
                      <td>{s.tipoTexto}</td>
                      <td>{s.cargo}</td>
                      <td>{s.regional?.abreviacion}</td>
                      <td className="mono">{s.ticket}</td>
                      <td><EstadoCelular estado={s.estado} /></td>
                      <td className="mono">{s.guiaDespacho ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          );
        })}
      </main>
    </>
  );
}
