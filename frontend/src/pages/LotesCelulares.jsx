import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import Encabezado from "../components/Encabezado.jsx";
import Ayuda from "../components/Ayuda.jsx";
import { fecha } from "../lib/celulares.jsx";

// Lotes que la gestora envía cada lunes a Colaboración TI
export default function LotesCelulares() {
  const navigate = useNavigate();
  const [lotes, setLotes] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api("/celulares/lotes").then(setLotes).catch((e) => setError(e.message));
  }, []);

  const pendientes = (lotes ?? []).filter((l) => l.despachadas < l.total).length;

  return (
    <>
      <Encabezado />
      <main className="contenido extra-ancho lista-lotes">
        <Link to="/" className="volver">← Inicio</Link>
        <div className="titulo-pagina">
          <h1>
            Lotes de celulares
            <Ayuda texto="Cada lunes la gestora envía aquí las solicitudes aprobadas. Abre un lote para ver los datos de cada celular y registrar la guía cuando lo despaches." />
          </h1>
        </div>
        {lotes && lotes.length > 0 && (
          <p className="cuenta-filas">{pendientes === 0 ? "Todos los lotes están despachados." : pendientes === 1 ? "1 lote tiene celulares por despachar." : `${pendientes} lotes tienen celulares por despachar.`}</p>
        )}

        {error && <p className="error">{error}</p>}
        <section className="tarjeta tabla-contenedor">
          {!lotes ? (
            <p className="nota suave">Cargando…</p>
          ) : lotes.length === 0 ? (
            <p className="nota suave">Aún no hay lotes. Llegan los lunes, cuando la gestora termina la revisión.</p>
          ) : (
            <table className="tabla una-linea">
              <thead>
                <tr><th>Lote</th><th>Fecha</th><th>Celulares</th><th>Despacho</th><th>Armó</th></tr>
              </thead>
              <tbody>
                {lotes.map((l) => (
                  <tr key={l.id} className="clic" onClick={() => navigate(`/celulares/lotes/${l.id}`)}>
                    <td><Link to={`/celulares/lotes/${l.id}`} className="enlace-usuario" onClick={(e) => e.stopPropagation()}>{l.nombre}</Link></td>
                    <td>{fecha(l.creadoEn)}</td>
                    <td>{l.total}</td>
                    <td><AvanceLote hechos={l.despachadas} total={l.total} /></td>
                    <td>{l.creadoPor?.nombre}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </main>
    </>
  );
}

// Barra corta con cuántos celulares del lote ya salieron
export function AvanceLote({ hechos, total }) {
  if (total > 0 && hechos === total) return <span className="estado estado-cel-despachada">Despachado</span>;
  return (
    <span className="avance-lote">
      <span className="barra" aria-hidden="true"><span style={{ width: `${total ? (hechos / total) * 100 : 0}%` }} /></span>
      {hechos} de {total}
    </span>
  );
}