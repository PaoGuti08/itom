import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import Encabezado from "../components/Encabezado.jsx";
import Ayuda from "../components/Ayuda.jsx";
import { useSesion } from "../sesion.jsx";
import { EstadoCelular, fechaHora } from "../lib/celulares.jsx";

// Pestañas de la lista: cada una agrupa uno o más estados
const PESTANAS = [
  { clave: "todas", texto: "Todas", estados: null },
  { clave: "borrador", texto: "Sin enviar", estados: ["borrador"] },
  { clave: "denegada", texto: "Denegadas", estados: ["denegada"] },
  { clave: "proceso", texto: "En proceso", estados: ["enviada", "aprobada", "en_lote"] },
  { clave: "despachada", texto: "Despachadas", estados: ["despachada"] },
];

export default function Celulares() {
  const { usuario } = useSesion();
  const { state } = useLocation();
  const navigate = useNavigate();
  const [lista, setLista] = useState(null);
  const [error, setError] = useState("");
  const [pestana, setPestana] = useState("todas");
  const [buscar, setBuscar] = useState("");

  const puedeSolicitar = ["coordinador", "analista", "gestor"].includes(usuario.rol) || usuario.esAdmin;
  const esGestora = usuario.rol === "gestor" || usuario.esAdmin;

  useEffect(() => {
    api("/celulares").then(setLista).catch((e) => setError(e.message));
  }, []);

  const cuenta = (p) => (lista ?? []).filter((s) => !p.estados || p.estados.includes(s.estado)).length;
  const actual = PESTANAS.find((p) => p.clave === pestana);
  const q = buscar.trim().toLowerCase();
  const visibles = (lista ?? [])
    .filter((s) => !actual.estados || actual.estados.includes(s.estado))
    .filter((s) => !q || [s.usuarioCorreo, s.ticket, s.areaNombre, s.cargo].some((v) => v?.toLowerCase().includes(q)));

  return (
    <>
      <Encabezado />
      <main className="contenido extra-ancho lista-celulares">
        <Link to="/" className="volver">← Inicio</Link>
        <div className="titulo-pagina">
          <h1>
            Solicitudes de celulares
            <Ayuda texto="Cada lunes se piden a Colaboración TI los celulares de las solicitudes enviadas y revisadas. Las denegadas vuelven aquí con el motivo para corregirlas." />
          </h1>
          <div className="acciones-titulo">
            <Link to="/celulares/aprobadas" className="boton secundario">Aprobadas</Link>
            {esGestora && <Link to="/celulares/revision" className="boton secundario">Revisar</Link>}
            {puedeSolicitar && <Link to="/celulares/nueva" className="boton">Nueva solicitud</Link>}
          </div>
        </div>

        {state?.aviso && <p className="aviso-ok">{state.aviso}</p>}
        {puedeSolicitar && (
          <p className="aviso-cierre">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
              <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
            </svg>
            Hora límite para la solicitud del lunes: <b>viernes 4:00 p. m.</b>
          </p>
        )}

        <div className="barra-filtros barra-celulares">
          <div className="pestanas">
            {PESTANAS.map((p) => (
              <button key={p.clave} type="button" className={`enlace pestana${pestana === p.clave ? " activa" : ""}${p.clave === "denegada" && cuenta(p) > 0 ? " con-error" : ""}`}
                onClick={() => setPestana(p.clave)}>
                {p.texto} <span className="cuenta">{cuenta(p)}</span>
              </button>
            ))}
          </div>
          <div className="derecha">
            <input type="search" placeholder="Buscar usuario, ticket o área" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
          </div>
        </div>

        {error && <p className="error">{error}</p>}
        <section className="tarjeta tabla-contenedor">
          {!lista ? (
            <p className="nota suave">Cargando…</p>
          ) : visibles.length === 0 ? (
            <p className="nota suave">{lista.length === 0 ? "Aún no hay solicitudes de celulares." : "No hay solicitudes en esta vista."}</p>
          ) : (
            <table className="tabla">
              <thead>
                <tr><th>Usuario</th><th>Tipo</th><th>Regional</th><th>Ticket</th><th>Estado</th><th>Diligenció</th><th>Actualizada</th></tr>
              </thead>
              <tbody>
                {visibles.map((s) => (
                  <tr key={s.id} className="clic" onClick={() => navigate(`/celulares/${s.id}`)}>
                    <td>
                      {s.usuarioCorreo ?? <span className="vacio-celda">Sin usuario</span>}
                      {s.esCelularArea && <span className="suave bloque">Celular del área {s.areaNombre}</span>}
                    </td>
                    <td>{s.tipoTexto ?? <span className="vacio-celda">—</span>}</td>
                    <td>{s.regional?.abreviacion ?? "—"}</td>
                    <td className="mono">{s.ticket ?? "—"}</td>
                    <td>
                      <EstadoCelular estado={s.estado} />
                      {s.estado === "denegada" && <span className="suave bloque">{s.motivoDenegacion}</span>}
                      {s.estado === "borrador" && s.faltantes.length > 0 && <span className="suave bloque">{s.faltantes.length === 1 ? "Falta 1 dato" : `Faltan ${s.faltantes.length} datos`}</span>}
                    </td>
                    <td>{s.esMia ? "Yo" : s.creadoPor?.nombre}</td>
                    <td className="suave">{fechaHora(s.actualizadaEn)}</td>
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