import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api.js";
import { ESTADOS, fecha } from "../formato.js";
import { descargarExcel } from "../lib/excel.js";
import Encabezado from "../components/Encabezado.jsx";
import { useSesion } from "../sesion.jsx";
import { Solicitudes } from "./Compras.jsx";

// CU06 Renovación por obsolescencia (RF12), dentro de Compras pero aparte de las solicitudes de compra:
// candidatos (equipos fuera de garantía) y sus solicitudes, que solo llevan ticket e información general, sin revisión.
// Semáforo de prioridad por meses fuera de garantía: alta ≥ 24, media 12 a 23, baja < 12.
const PRIORIDADES = { alta: ["rojo", "Alta"], media: ["amarillo", "Media"], baja: ["verde", "Baja"] };
const meses = (n) => `${n} ${n === 1 ? "mes" : "meses"}`;

export default function Renovacion() {
  const [params, setParams] = useSearchParams();
  const { usuario } = useSesion();
  const vista = params.get("vista") === "solicitudes" ? "solicitudes" : "candidatos";
  // Desde un candidato: ?vista=solicitudes&serial=...&tipo=... abre el formulario lleno
  const prellenado = params.get("serial") ? { serialActual: params.get("serial"), tipoEquipo: params.get("tipo") ?? "" } : null;
  return (
    <>
      <Encabezado />
      <main className="contenido ancho">
        <Link to="/" className="volver">← Inicio</Link>
        <h1>Renovación por obsolescencia</h1>
        <div className="pestanas">
          <button type="button" className={`enlace pestana${vista === "candidatos" ? " activa" : ""}`} onClick={() => setParams({})}>Candidatos a renovación</button>
          <button type="button" className={`enlace pestana${vista === "solicitudes" ? " activa" : ""}`} onClick={() => setParams({ vista: "solicitudes" })}>Solicitudes de renovación</button>
        </div>
        {vista === "candidatos" ? <Candidatos /> : (
          <Solicitudes key={params.toString()} ambito="renovacion" registra={["gestor", "coordinador", "analista"].includes(usuario.rol)}
            esGestor={usuario.rol === "gestor"} prellenado={prellenado} inicial={Number(params.get("solicitud")) || null} />
        )}
      </main>
    </>
  );
}

function Candidatos() {
  const [prioridad, setPrioridad] = useState("");
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const { usuario } = useSesion();
  const puedeSolicitar = ["gestor", "coordinador", "analista"].includes(usuario.rol);

  useEffect(() => {
    api("/renovacion").then(setDatos).catch((err) => setError(err.message));
  }, []);

  async function exportar() {
    try {
      await descargarExcel(`candidatos-renovacion-${new Date().toISOString().slice(0, 10)}.xlsx`, [{
        nombre: "Candidatos a renovación",
        columnas: [
          { titulo: "Serial", ancho: 18, valor: (c) => c.serial },
          { titulo: "Activo fijo", ancho: 12, valor: (c) => c.activoFijo },
          { titulo: "Tipo", ancho: 22, valor: (c) => c.tipo },
          { titulo: "Modelo", ancho: 18, valor: (c) => [c.fabricante, c.modelo].filter(Boolean).join(" ") },
          { titulo: "Estado", ancho: 12, valor: (c) => ESTADOS[c.estado] },
          { titulo: "Regional", ancho: 10, valor: (c) => c.regional },
          { titulo: "Tienda", ancho: 12, valor: (c) => c.tienda },
          { titulo: "Responsable", ancho: 24, valor: (c) => c.responsable },
          { titulo: "Compra", ancho: 12, valor: (c) => fecha(c.fechaCompra) },
          { titulo: "Fin de garantía", ancho: 14, valor: (c) => fecha(c.finGarantia) },
          { titulo: "Meses fuera de garantía", ancho: 12, valor: (c) => c.mesesObsolescencia },
          { titulo: "Prioridad", ancho: 10, valor: (c) => PRIORIDADES[c.prioridad][1] },
          { titulo: "Solicitud de renovación", ancho: 14, valor: (c) => c.solicitud ?? "" },
        ],
        filas: lista,
      }]);
    } catch (err) {
      setError(`No se pudo exportar: ${err.message}`);
    }
  }

  const r = datos?.resumen;
  const lista = (datos?.candidatos ?? []).filter((c) => !prioridad || c.prioridad === prioridad);
  return (
    <>
        <div className="titulo-con-accion">
          <p className="suave">Equipos no retirados fuera de garantía, por tiempo de obsolescencia (meses desde el fin de la garantía).</p>
          <button type="button" className="secundario" onClick={exportar} disabled={!lista.length}>Exportar a Excel</button>
        </div>

        <div className="opciones">
          {[["", "Todas"], ...Object.entries(PRIORIDADES).map(([k, [, t]]) => [k, `Prioridad ${t.toLowerCase()}`])].map(([valor, texto]) => (
            <label key={valor} className="opcion">
              <input type="radio" checked={prioridad === valor} onChange={() => setPrioridad(valor)} /> {texto}
            </label>
          ))}
        </div>
        {error && <p className="error">{error}</p>}
        <section className="tarjeta tabla-contenedor">
          {r && (
            <div className="cifras">
              <div><strong>{r.total}</strong><span>fuera de garantía</span></div>
              <div><strong>{r.alta}</strong><span><span className="capsula capsula-rojo">Alta</span> 24 meses o más</span></div>
              <div><strong>{r.media}</strong><span><span className="capsula capsula-amarillo">Media</span> 12 a 23 meses</span></div>
              <div><strong>{r.baja}</strong><span><span className="capsula capsula-verde">Baja</span> menos de 12 meses</span></div>
              <div><strong>{r.conSolicitud}</strong><span>ya con solicitud</span></div>
            </div>
          )}
          {!datos ? (
            <p className="nota suave">Cargando…</p>
          ) : lista.length === 0 ? (
            <p className="nota suave">No hay equipos fuera de garantía con esta prioridad.</p>
          ) : (
            <table className="tabla">
              <thead>
                <tr><th>Serial</th><th>Tipo y modelo</th><th>Estado</th><th>Regional</th><th>Ubicación</th><th>Fin de garantía</th><th>Obsolescencia</th><th>Solicitud</th></tr>
              </thead>
              <tbody>
                {lista.map((c) => (
                  <tr key={c.id} onClick={() => navigate(`/activos/${c.id}`)}>
                    <td>{c.serial}</td>
                    <td>{c.tipo}<br /><span className="suave">{[c.fabricante, c.modelo].filter(Boolean).join(" ")}</span></td>
                    <td>{ESTADOS[c.estado]}</td>
                    <td>{c.regional ?? "—"}</td>
                    <td>{c.tienda ?? c.responsable ?? "—"}</td>
                    <td className="sin-corte">{fecha(c.finGarantia)}</td>
                    <td className="sin-corte"><span className={`capsula capsula-${PRIORIDADES[c.prioridad][0]}`}>{meses(c.mesesObsolescencia)}</span></td>
                    <td onClick={(e) => e.stopPropagation()}>
                      {c.solicitud ? (
                        <Link to={`/renovacion?vista=solicitudes&solicitud=${c.solicitudId}`} className="mono">{c.solicitud}</Link>
                      ) : puedeSolicitar ? (
                        <Link to={`/renovacion?vista=solicitudes&serial=${encodeURIComponent(c.serial)}&tipo=${encodeURIComponent(c.tipo)}`}>Solicitar</Link>
                      ) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
    </>
  );
}
