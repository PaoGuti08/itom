import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { descargarExcel } from "../lib/excel.js";
import { useSesion } from "../sesion.jsx";
import Encabezado from "../components/Encabezado.jsx";
import Ayuda from "../components/Ayuda.jsx";

const ESTADOS = { AC: "Activa", CT: "Cerrada temporalmente", CE: "Cerrada" };
const dia = (v) => (v ? v.split("-").reverse().join("/") : "");
const mapa = (t) => (t.latitud != null && t.longitud != null ? `https://www.google.com/maps?q=${t.latitud},${t.longitud}` : null);

// Columnas que cada persona puede mostrar u ocultar. "inicial": se ven la primera vez.
const COLUMNAS = [
  { id: "codigo", titulo: "Código", inicial: true, ancho: 11 },
  { id: "nombre", titulo: "Tienda", inicial: true, ancho: 30 },
  { id: "estado", titulo: "Estado", inicial: true, ancho: 10, celda: (t) => <span className={`estado-tienda ${t.estado}`}>{t.estado}</span> },
  { id: "regional", titulo: "Regional", inicial: true, ancho: 10 },
  { id: "centro", titulo: "Centro", ancho: 24 },
  { id: "cliente", titulo: "Cliente SAP", ancho: 12 },
  { id: "municipio", titulo: "Municipio", inicial: true, ancho: 18 },
  { id: "departamento", titulo: "Departamento", ancho: 18 },
  { id: "barrio", titulo: "Barrio", ancho: 18 },
  { id: "direccion", titulo: "Dirección", inicial: true, ancho: 32 },
  { id: "coordenadas", titulo: "Coordenadas", ancho: 22,
    valor: (t) => (t.latitud != null ? `${t.latitud}, ${t.longitud}` : ""),
    celda: (t) => (mapa(t) ? <a href={mapa(t)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>{t.latitud}, {t.longitud}</a> : "") },
  { id: "puestos", titulo: "Puestos POS", inicial: true, ancho: 11 },
  { id: "gerente", titulo: "Gerente de ventas", ancho: 26 },
  { id: "jefeZona", titulo: "Jefe de zona", ancho: 26 },
  { id: "apertura", titulo: "Apertura", ancho: 12, valor: (t) => dia(t.apertura) },
  { id: "cierre", titulo: "Cierre", ancho: 12, valor: (t) => dia(t.cierre) },
];
const valorDe = (c, t) => (c.valor ? c.valor(t) : t[c.id] ?? "");
const POR_PAGINA = 100;

// Las columnas elegidas se guardan en este navegador, por persona
const clave = (usuario) => `itom.tiendas.columnas.${usuario?.nombre ?? "todos"}`;
function leerColumnas(usuario) {
  try {
    const guardadas = JSON.parse(localStorage.getItem(clave(usuario)));
    if (Array.isArray(guardadas) && guardadas.length) return guardadas;
  } catch { /* sin columnas guardadas */ }
  return COLUMNAS.filter((c) => c.inicial).map((c) => c.id);
}

export default function ConsultaTiendas() {
  const { usuario } = useSesion();
  const navigate = useNavigate();
  const [tiendas, setTiendas] = useState(null);
  const [error, setError] = useState("");
  const [buscar, setBuscar] = useState("");
  const [regional, setRegional] = useState("");
  const [estado, setEstado] = useState("abiertas");
  const [visibles, setVisibles] = useState(() => leerColumnas(usuario));
  const [eligiendo, setEligiendo] = useState(false);
  const [orden, setOrden] = useState({ id: "codigo", asc: true });
  const [mostrar, setMostrar] = useState(POR_PAGINA);

  useEffect(() => {
    api("/consulta-tiendas").then(setTiendas).catch((err) => setError(err.message));
  }, []);

  function alternarColumna(id) {
    const nuevas = visibles.includes(id) ? visibles.filter((c) => c !== id) : [...visibles, id];
    if (!nuevas.length) return; // al menos una columna
    setVisibles(nuevas);
    try { localStorage.setItem(clave(usuario), JSON.stringify(nuevas)); } catch { /* no se pudo guardar */ }
  }

  const regionales = useMemo(() => [...new Set((tiendas ?? []).map((t) => t.regional))].sort(), [tiendas]);
  const columnas = COLUMNAS.filter((c) => visibles.includes(c.id));

  const filtradas = useMemo(() => {
    if (!tiendas) return [];
    const texto = buscar.trim().toUpperCase();
    const lista = tiendas.filter((t) =>
      (!regional || t.regional === regional)
      && (estado === "todas" || (estado === "abiertas" ? t.estado !== "CE" : t.estado === estado))
      && (!texto || [t.codigo, t.nombre, t.cliente, t.municipio, t.barrio, t.direccion]
        .some((v) => v && v.toUpperCase().includes(texto))));
    const col = COLUMNAS.find((c) => c.id === orden.id);
    const signo = orden.asc ? 1 : -1;
    return [...lista].sort((a, b) => {
      const x = valorDe(col, a);
      const y = valorDe(col, b);
      if (typeof x === "number" || typeof y === "number") return ((x ?? -1) - (y ?? -1)) * signo;
      return String(x).localeCompare(String(y), "es", { numeric: true }) * signo;
    });
  }, [tiendas, buscar, regional, estado, orden]);

  useEffect(() => setMostrar(POR_PAGINA), [buscar, regional, estado]);

  const ordenarPor = (id) => setOrden((o) => ({ id, asc: o.id === id ? !o.asc : true }));

  function exportar() {
    const hoy = new Date().toLocaleDateString("en-CA");
    descargarExcel(`tiendas-${hoy}.xlsx`, [{
      nombre: "Tiendas",
      columnas: columnas.map((c) => ({ titulo: c.titulo, ancho: c.ancho, valor: (t) => valorDe(c, t) })),
      filas: filtradas,
    }]);
  }

  return (
    <>
      <Encabezado />
      <main className="contenido ancho">
        <div className="titulo-pagina">
          <h1>Tiendas
            <Ayuda texto="Todas las tiendas de tus regionales, abiertas y cerradas, con los datos de TiendasSAP y BCT. Elige las columnas que usas: quedan guardadas para la próxima vez. Da clic en una tienda para ver su ficha." />
          </h1>
          {usuario?.rol === "gestor" && <Link to="/tiendas" className="enlace-lateral">Maestro de tiendas →</Link>}
        </div>
        {error && <p className="error">{error}</p>}

        <section className="tarjeta">
          <div className="barra-filtros">
            <label>Buscar
              <input type="search" placeholder="Código, nombre, cliente o municipio" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
            </label>
            <label>Regional
              <select value={regional} onChange={(e) => setRegional(e.target.value)}>
                <option value="">Todas</option>
                {regionales.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </label>
            <label>Estado
              <select value={estado} onChange={(e) => setEstado(e.target.value)}>
                <option value="abiertas">Abiertas (AC y CT)</option>
                <option value="todas">Todas</option>
                {Object.entries(ESTADOS).map(([k, v]) => <option key={k} value={k}>{k} · {v}</option>)}
              </select>
            </label>
            <div className="derecha">
              <button type="button" className="secundario pequeno" onClick={() => setEligiendo(!eligiendo)}>Columnas</button>
              <button type="button" className="secundario pequeno" disabled={!filtradas.length} onClick={exportar}>Exportar a Excel</button>
            </div>
          </div>

          {eligiendo && (
            <div className="panel-columnas">
              {COLUMNAS.map((c) => (
                <label key={c.id} className="casilla">
                  <input type="checkbox" checked={visibles.includes(c.id)} onChange={() => alternarColumna(c.id)} /> {c.titulo}
                </label>
              ))}
            </div>
          )}

          {!tiendas ? (
            <p className="nota suave">Cargando…</p>
          ) : (
            <>
              <p className="cuenta-filas">{filtradas.length.toLocaleString("es-CO")} de {tiendas.length.toLocaleString("es-CO")} tiendas</p>
              <div className="tabla-scroll">
                <table className="tabla compacta">
                  <thead>
                    <tr>
                      {columnas.map((c) => (
                        <th key={c.id} className="ordenable" onClick={() => ordenarPor(c.id)}>
                          {c.titulo}{orden.id === c.id ? (orden.asc ? " ↑" : " ↓") : ""}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filtradas.slice(0, mostrar).map((t) => (
                      <tr key={t.id} className="clic" title="Ver la ficha de la tienda" onClick={() => navigate(`/consulta-tiendas/${t.id}`)}>
                        {columnas.map((c) => {
                          const v = c.celda ? c.celda(t) : valorDe(c, t);
                          return <td key={c.id} className={v === "" || v == null ? "vacio-celda" : ""}>{v === "" || v == null ? "—" : v}</td>;
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {filtradas.length > mostrar && (
                <div className="ver-mas">
                  <button type="button" className="secundario pequeno" onClick={() => setMostrar(mostrar + POR_PAGINA)}>
                    Ver {Math.min(POR_PAGINA, filtradas.length - mostrar)} más
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </main>
    </>
  );
}