import { Fragment, useEffect, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { api } from "../api.js";
import { ROLES_REGISTRO } from "../formato.js";
import { descargarExcel } from "../lib/excel.js";
import { useSesion } from "../sesion.jsx";
import Encabezado from "../components/Encabezado.jsx";

const VACIA = { causa: "", ticket: "", responsable: "", observaciones: "" };

// Fecha y hora cortas: "31/10/26, 4:00 p. m."
const cuando = (v) => new Date(v).toLocaleString("es-CO", { dateStyle: "short", timeStyle: "short" });

export default function PosFalla() {
  const { usuario } = useSesion();
  const { state } = useLocation();
  // La pestaña va en la dirección (/pos o /pos?vista=recuperados) para que el menú pueda abrir cualquiera
  const [params, setParams] = useSearchParams();
  const estado = params.get("vista") === "recuperados" ? "recuperadas" : "abiertas";
  const setEstado = (e) => setParams(e === "recuperadas" ? { vista: "recuperados" } : {});
  const [texto, setTexto] = useState("");
  const [novedades, setNovedades] = useState(null);
  const [ultimo, setUltimo] = useState(null);
  const [editando, setEditando] = useState(null);
  const [datos, setDatos] = useState(VACIA);
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const puedeEditar = ROLES_REGISTRO.includes(usuario.rol);

  function cargar() {
    setError("");
    api(`/pos/novedades?estado=${estado}&q=${encodeURIComponent(texto.trim())}`)
      .then(setNovedades)
      .catch((err) => setError(err.message));
  }
  useEffect(cargar, [estado]);
  useEffect(() => {
    api("/pos/cortes").then((c) => setUltimo(c[0] ?? null)).catch(() => {});
  }, []);

  function abrir(n) {
    setEditando(n.id);
    setDatos({ causa: n.causa ?? "", ticket: n.ticket ?? "", responsable: n.responsable ?? "", observaciones: n.observaciones ?? "" });
    setError("");
  }

  async function guardar(e) {
    e.preventDefault();
    setGuardando(true);
    setError("");
    try {
      await api(`/pos/novedades/${editando}`, { metodo: "PATCH", datos });
      setEditando(null);
      cargar();
    } catch (err) {
      setError(err.message);
    } finally {
      setGuardando(false);
    }
  }

  // Exporta la lista que se está viendo (con la búsqueda aplicada)
  async function exportar() {
    const recuperadas = estado === "recuperadas";
    try {
      await descargarExcel(`pos-${recuperadas ? "recuperados" : "en-falla"}-${new Date().toISOString().slice(0, 10)}.xlsx`, [{
        nombre: recuperadas ? "Recuperados" : "En falla",
        columnas: [
          { titulo: "Tienda", ancho: 34, valor: (n) => n.tienda },
          { titulo: "POS", ancho: 6, valor: (n) => n.pos },
          { titulo: "Regional", ancho: 10, valor: (n) => n.regional },
          { titulo: "Coordinador", ancho: 26, valor: (n) => n.coordinador },
          { titulo: "Estado", ancho: 12, valor: (n) => n.estadoMonitoreo },
          { titulo: "Tienda CT", ancho: 10, valor: (n) => (n.tiendaTemporal ? "Sí" : "No") },
          { titulo: "En falla desde", ancho: 18, valor: (n) => new Date(n.desde) },
          ...(recuperadas ? [{ titulo: "Recuperado", ancho: 18, valor: (n) => new Date(n.recuperadaEn) }] : []),
          { titulo: "Días", ancho: 8, valor: (n) => n.dias },
          { titulo: "Causa", ancho: 28, valor: (n) => n.causa },
          { titulo: "Ticket", ancho: 14, valor: (n) => n.ticket },
          { titulo: "Responsable", ancho: 22, valor: (n) => n.responsable },
          { titulo: "Observaciones", ancho: 40, valor: (n) => n.observaciones },
        ],
        filas: novedades,
      }]);
    } catch (err) {
      setError(`No se pudo exportar: ${err.message}`);
    }
  }

  const cambiar = (campo) => (e) => setDatos({ ...datos, [campo]: e.target.value });

  return (
    <>
      <Encabezado />
      <main className="contenido">
        <Link to="/" className="volver">← Inicio</Link>
        <div className="titulo-con-accion">
          <h1>POS en falla</h1>
          <div className="grupo-botones">
            {usuario.rol === "gestor" && <Link to="/pos/enviar" className="boton secundario">Enviar informe</Link>}
            {usuario.rol === "gestor" && <Link to="/pos/cargar" className="boton">Cargar corte</Link>}
          </div>
        </div>
        {state?.aviso && <p className="aviso-ok">{state.aviso}</p>}
        <p className="suave">
          {ultimo
            ? `Último corte: ${cuando(ultimo.fechaHora)} · ${ultimo.enFalla} en falla, ${ultimo.nuevos} nuevos, ${ultimo.recuperados} recuperados.`
            : "Aún no se ha cargado ningún corte."}
        </p>

        <div className="pestanas">
          <button className={estado === "abiertas" ? "" : "secundario"} onClick={() => setEstado("abiertas")}>Defective y Offline</button>
          <button className={estado === "recuperadas" ? "" : "secundario"} onClick={() => setEstado("recuperadas")}>Recuperados (30 días)</button>
        </div>
        <form className="buscador" onSubmit={(e) => { e.preventDefault(); cargar(); }}>
          <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Código o nombre de tienda" />
          <button>Buscar</button>
          <button type="button" className="secundario" onClick={exportar} disabled={!novedades?.length}>Exportar a Excel</button>
        </form>
        {error && editando === null && <p className="error">{error}</p>}

        <section className="tarjeta tabla-contenedor">
          {!novedades ? (
            <p className="nota suave">Cargando…</p>
          ) : novedades.length === 0 ? (
            <p className="nota suave">{estado === "abiertas" ? "No hay POS en falla en tus regionales." : "No hay POS recuperados en los últimos 30 días."}</p>
          ) : (
            <table className="tabla fija">
              <thead>
                <tr>
                  <th>Tienda</th><th>POS</th><th>Regional</th><th>Coordinador</th><th>Estado</th>
                  <th>Desde</th><th>Días</th><th>Novedad</th>{puedeEditar && estado === "abiertas" && <th></th>}
                </tr>
              </thead>
              <tbody>
                {novedades.map((n) => (
                  <Fragment key={n.id}>
                    <tr className={`${n.dias >= 9 ? "critica" : ""}${editando === n.id ? " editando" : ""}`}>
                      <td>
                        {n.tienda}
                        {n.tiendaTemporal && (
                          <span className="alerta" title="En BCT figura cerrada temporalmente (CT). Revisa si ya está activa.">⚠ CT</span>
                        )}
                      </td>
                      <td>{n.pos}</td>
                      <td>{n.regional}</td>
                      <td>{n.coordinador}</td>
                      <td><span className={`estado ${n.estadoMonitoreo === "Offline" ? "estado-retirado" : "estado-en_reparacion"}`}>{n.estadoMonitoreo}</span></td>
                      <td>{cuando(n.desde)}</td>
                      <td><strong>{n.dias}</strong></td>
                      <td>
                        {n.causa ? (
                          <>
                            {n.causa}
                            <span className="suave"> · {n.ticket}{n.responsable ? ` · ${n.responsable}` : ""}</span>
                          </>
                        ) : (
                          <span className="suave">Sin registrar</span>
                        )}
                      </td>
                      {puedeEditar && estado === "abiertas" && (
                        <td className="celda-acciones">
                          {editando !== n.id && (
                            <button className="secundario pequeno" onClick={() => abrir(n)}>{n.causa ? "Editar" : "Registrar"}</button>
                          )}
                        </td>
                      )}
                    </tr>
                    {/* La novedad se escribe en una fila debajo, con los campos uno al lado del otro */}
                    {editando === n.id && (
                      <tr className="fila-novedad">
                        <td colSpan={9}>
                          <form className="novedad-fila" onSubmit={guardar} noValidate>
                            <input required maxLength={120} placeholder="Causa" value={datos.causa} onChange={cambiar("causa")} />
                            <input required maxLength={20} placeholder="Ticket (o N/A)" value={datos.ticket} onChange={cambiar("ticket")} />
                            <input maxLength={120} placeholder="Responsable" value={datos.responsable} onChange={cambiar("responsable")} />
                            <input maxLength={300} placeholder="Observaciones" value={datos.observaciones} onChange={cambiar("observaciones")} />
                            <div className="acciones-fila">
                              <button className="pequeno" disabled={guardando}>{guardando ? "Guardando…" : "Guardar"}</button>
                              <button type="button" className="secundario pequeno" onClick={() => { setEditando(null); setError(""); }}>Cancelar</button>
                            </div>
                            {error && <p className="error">{error}</p>}
                          </form>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </main>
    </>
  );
}