import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api.js";
import { ROLES_REGISTRO, ubicacion } from "../formato.js";
import { useSesion } from "../sesion.jsx";
import Encabezado from "../components/Encabezado.jsx";
import EstadoActivo from "../components/EstadoActivo.jsx";

export default function ConsultarActivo() {
  // El texto buscado queda en la dirección (?q=...), así "Atrás" conserva la búsqueda
  const [params, setParams] = useSearchParams();
  const q = params.get("q") || "";
  const [texto, setTexto] = useState(q);
  const [resultados, setResultados] = useState(null);
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);
  const navigate = useNavigate();
  const { usuario } = useSesion();

  useEffect(() => {
    if (!q) return;
    setCargando(true);
    setError("");
    api(`/activos/buscar?q=${encodeURIComponent(q)}`)
      .then(setResultados)
      .catch((err) => {
        setResultados(null);
        setError(err.message);
      })
      .finally(() => setCargando(false));
  }, [q]);

  function buscar(e) {
    e.preventDefault();
    const limpio = texto.trim();
    if (limpio.length < 3) {
      setError("Escriba al menos 3 caracteres");
      return;
    }
    setParams({ q: limpio });
  }

  return (
    <>
      <Encabezado />
      <main className="contenido">
        <Link to="/" className="volver">← Inicio</Link>
        <div className="titulo-con-accion">
          <h1>Activos</h1>
          {ROLES_REGISTRO.includes(usuario.rol) && <Link to="/activos/nuevo" className="boton">Registrar entrada</Link>}
        </div>
        <p className="suave">Busca por serial, IMEI, activo fijo, responsable, usuario o código de tienda.</p>

        <form className="buscador" onSubmit={buscar}>
          <input value={texto} onChange={(e) => setTexto(e.target.value)}
            placeholder="Ej.: 53R68, 358732, 6A039001" autoFocus />
          <button disabled={cargando}>{cargando ? "Buscando..." : "Buscar"}</button>
        </form>

        {error && <p className="error">{error}</p>}

        {resultados && resultados.length === 0 && (
          <p className="suave">No se encontraron activos para "{q}".</p>
        )}

        {resultados && resultados.length > 0 && (
          <div className="tarjeta tabla-contenedor">
            <table className="tabla">
              <thead>
                <tr>
                  <th>Serial</th>
                  <th>IMEI</th>
                  <th>Tipo</th>
                  <th>Modelo</th>
                  <th>Estado</th>
                  <th>Ubicación</th>
                  <th>Regional</th>
                </tr>
              </thead>
              <tbody>
                {resultados.map((a) => (
                  <tr key={a.id} onClick={() => navigate(`/activos/${a.id}`)}>
                    <td className="mono">{a.serial}</td>
                    <td className="mono">{a.imei || <span className="vacio-celda">—</span>}</td>
                    <td>{a.modelo.tipo.nombre}</td>
                    <td>{a.modelo.descripcion || a.modelo.modelo}</td>
                    <td><EstadoActivo estado={a.estado} /></td>
                    <td>{ubicacion(a)}</td>
                    <td>{a.regional?.abreviacion || "Nacional"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {resultados.length === 50 && (
              <p className="suave nota">Se muestran los primeros 50. Escribe algo más específico para afinar.</p>
            )}
          </div>
        )}
      </main>
    </>
  );
}