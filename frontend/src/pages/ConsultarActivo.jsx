import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api.js";
import { ROLES_REGISTRO, ubicacion, tipoEquipo, modeloEquipo } from "../formato.js";
import { useSesion } from "../sesion.jsx";
import Encabezado from "../components/Encabezado.jsx";
import EstadoActivo from "../components/EstadoActivo.jsx";

const ESTADOS = [["", "Activos (sin retirados)"], ["bodega", "En bodega"], ["asignado", "Asignados"], ["en_reparacion", "En reparación"], ["retirado", "Retirados"]];

// Tabla de activos: la usan el buscador y la lista; al elegir uno se abre su ficha
function TablaActivos({ activos }) {
  const navigate = useNavigate();
  return (
    <table className="tabla">
      <thead>
        <tr><th>Serial</th><th>IMEI</th><th>Tipo</th><th>Modelo</th><th>Estado</th><th>Ubicación</th><th>Regional</th></tr>
      </thead>
      <tbody>
        {activos.map((a) => (
          <tr key={a.id} onClick={() => navigate(`/activos/${a.id}`)}>
            <td className="mono">{a.serial}</td>
            <td className="mono">{a.imei || <span className="vacio-celda">—</span>}</td>
            <td>{tipoEquipo(a.modelo.tipo.nombre)}</td>
            <td>{modeloEquipo(a.modelo)}</td>
            <td><EstadoActivo estado={a.estado} /></td>
            <td>{ubicacion(a)}</td>
            <td>{a.regional?.abreviacion || "Nacional"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// Paginación: Anterior, hasta 3 números (la ventana avanza con la página) y Siguiente
function Paginacion({ pagina, paginas, irA }) {
  const desde = Math.max(1, Math.min(pagina - 1, paginas - 2));
  const numeros = Array.from({ length: Math.min(3, paginas) }, (_, i) => desde + i);
  return (
    <nav className="paginacion" aria-label="Páginas">
      <button type="button" className="secundario" disabled={pagina <= 1} onClick={() => irA(pagina - 1)}>← Anterior</button>
      {numeros.map((n) => (
        <button key={n} type="button" className={`numero-pagina${n === pagina ? " actual" : ""}`} aria-current={n === pagina ? "page" : undefined} onClick={() => n !== pagina && irA(n)}>{n}</button>
      ))}
      <button type="button" className="secundario" disabled={pagina >= paginas} onClick={() => irA(pagina + 1)}>Siguiente →</button>
    </nav>
  );
}

export default function ConsultarActivo() {
  // La búsqueda y los filtros quedan en la dirección (?q=..., ?tipo=...), así "Atrás" los conserva
  const [params, setParams] = useSearchParams();
  const q = params.get("q") || "";
  const tipo = params.get("tipo") || "";
  const estado = params.get("estado") || "";
  const regional = params.get("regional") || "";
  const pagina = Number(params.get("pagina")) || 1;
  const [texto, setTexto] = useState(q);
  const [resultados, setResultados] = useState(null);
  const [lista, setLista] = useState(null);
  const [catalogos, setCatalogos] = useState({ tipos: [], regionales: [] });
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);
  const { usuario } = useSesion();

  useEffect(() => {
    Promise.all([api("/catalogos/tipos"), api("/catalogos/regionales")])
      .then(([tipos, regionales]) => setCatalogos({ tipos, regionales }))
      .catch(() => {});
  }, []);

  // 1. Buscador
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

  // 2. Lista de los activos que el usuario puede ver
  useEffect(() => {
    if (q) return;
    const filtros = new URLSearchParams({ pagina: String(pagina), ...(tipo && { tipo }), ...(estado && { estado }), ...(regional && { regional }) });
    api(`/activos?${filtros}`).then(setLista).catch((err) => setError(err.message));
  }, [q, tipo, estado, regional, pagina]);

  function buscar(e) {
    e.preventDefault();
    const limpio = texto.trim();
    if (limpio.length < 3) {
      setError("Escriba al menos 3 caracteres");
      return;
    }
    setParams({ q: limpio });
  }

  // Cambia un filtro de la lista y vuelve a la página 1
  function filtrar(campo, valor) {
    const nuevos = Object.fromEntries([...params.entries()].filter(([k]) => k !== "q" && k !== "pagina" && k !== campo));
    if (valor) nuevos[campo] = valor;
    setParams(nuevos);
  }
  const irA = (n) => setParams({ ...Object.fromEntries([...params.entries()].filter(([k]) => k !== "q")), pagina: String(n) });
  function verLista() {
    setTexto("");
    setResultados(null);
    setError("");
    setParams({});
  }

  const paginas = lista ? Math.max(1, Math.ceil(lista.total / lista.porPagina)) : 1;

  return (
    <>
      <Encabezado />
      <main className="contenido pagina-activos">
        <Link to="/" className="volver">← Inicio</Link>
        <div className="titulo-con-accion">
          <h1>Activos</h1>
          {ROLES_REGISTRO.includes(usuario.rol) && <Link to="/activos/nuevo" className="boton">Registrar entrada</Link>}
        </div>
        <p className="suave">Busca por serial, IMEI, activo fijo, responsable, usuario o código de tienda, o recorre la lista de abajo.</p>

        <form className="buscador" onSubmit={buscar}>
          <input value={texto} onChange={(e) => setTexto(e.target.value)}
            placeholder="Ej.: 53R68, 358732, 6A039001" autoFocus />
          <button disabled={cargando}>{cargando ? "Buscando..." : "Buscar"}</button>
        </form>

        {error && <p className="error">{error}</p>}

        {q ? (
          <>
            <div className="titulo-con-accion lista-activos-titulo">
              <h2>Resultados para "{q}"</h2>
              <button type="button" className="enlace" onClick={verLista}>Ver la lista de activos</button>
            </div>
            {resultados && resultados.length === 0 && <p className="suave">No se encontraron activos para "{q}".</p>}
            {resultados && resultados.length > 0 && (
              <div className="tarjeta tabla-contenedor">
                <TablaActivos activos={resultados} />
                {resultados.length === 50 && <p className="suave nota">Se muestran los primeros 50. Escribe algo más específico para afinar.</p>}
              </div>
            )}
          </>
        ) : (
          <>
            <div className="titulo-con-accion lista-activos-titulo">
              <h2>Activos que puedes ver</h2>
              {lista && <span className="suave">{lista.total.toLocaleString("es-CO")} activos · {usuario.alcance || "Nacional"}</span>}
            </div>
            <div className="acciones filtros-conectividad">
              <label className="opcion">Tipo
                <select value={tipo} onChange={(e) => filtrar("tipo", e.target.value)}>
                  <option value="">Todos</option>
                  {catalogos.tipos.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
                </select>
              </label>
              <label className="opcion">Estado
                <select value={estado} onChange={(e) => filtrar("estado", e.target.value)}>
                  {ESTADOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                </select>
              </label>
              {catalogos.regionales.length > 1 && (
                <label className="opcion">Regional
                  <select value={regional} onChange={(e) => filtrar("regional", e.target.value)}>
                    <option value="">Todas</option>
                    {catalogos.regionales.map((r) => <option key={r.id} value={r.id}>{r.abreviacion} · {r.nombre}</option>)}
                  </select>
                </label>
              )}
            </div>
            {!lista ? <p className="suave">Cargando…</p> : lista.activos.length === 0 ? (
              <p className="suave">No hay activos con esos filtros.</p>
            ) : (
              <div className="tarjeta tabla-contenedor">
                <TablaActivos activos={lista.activos} />
                <Paginacion pagina={pagina} paginas={paginas} irA={irA} />
              </div>
            )}
          </>
        )}
      </main>
    </>
  );
}
