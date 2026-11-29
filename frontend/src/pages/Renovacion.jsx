import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { ESTADOS, fecha } from "../formato.js";
import { descargarExcel } from "../lib/excel.js";
import Encabezado from "../components/Encabezado.jsx";
import { useSesion } from "../sesion.jsx";

// CU06 Consultar candidatos a renovación (RF12): garantía o leasing vencidos, o más de 5 años desde la compra
const CRITERIOS = [
  ["", "Todos"],
  ["garantia", "Garantía vencida"],
  ["leasing", "Leasing vencido"],
  ["antiguedad", "Más de 5 años"],
];

const motivos = (c) =>
  [c.garantiaVencida && "Garantía", c.leasingVencido && "Leasing", c.mayor5Anios && "+5 años"].filter(Boolean).join(" · ");

export default function Renovacion() {
  const [criterio, setCriterio] = useState("");
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const { usuario } = useSesion();
  const puedeSolicitar = ["gestor", "coordinador", "analista"].includes(usuario.rol);

  function elegir(valor) {
    setCriterio(valor);
    setDatos(null);
  }

  useEffect(() => {
    api(`/renovacion${criterio ? `?criterio=${criterio}` : ""}`)
      .then(setDatos)
      .catch((err) => setError(err.message));
  }, [criterio]);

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
          { titulo: "Fin de leasing", ancho: 14, valor: (c) => fecha(c.finLeasing) },
          { titulo: "Motivo", ancho: 26, valor: motivos },
          { titulo: "Solicitud de compra", ancho: 14, valor: (c) => c.solicitud ?? "" },
        ],
        filas: datos.candidatos,
      }]);
    } catch (err) {
      setError(`No se pudo exportar: ${err.message}`);
    }
  }

  const r = datos?.resumen;
  return (
    <>
      <Encabezado />
      <main className="contenido ancho">
        <Link to="/compras" className="volver">← Compras</Link>
        <div className="titulo-con-accion">
          <h1>Renovación por obsolescencia</h1>
          <button type="button" className="secundario" onClick={exportar} disabled={!datos?.candidatos.length}>Exportar a Excel</button>
        </div>
        <p className="suave">Equipos no retirados con la garantía o el leasing vencidos, o con más de 5 años desde la compra.</p>

        <div className="opciones">
          {CRITERIOS.map(([valor, texto]) => (
            <label key={valor} className="opcion">
              <input type="radio" checked={criterio === valor} onChange={() => elegir(valor)} /> {texto}
            </label>
          ))}
        </div>

        {error && <p className="error">{error}</p>}
        <section className="tarjeta tabla-contenedor">
          {r && (
            <div className="cifras">
              <div><strong>{r.total}</strong><span>candidatos</span></div>
              <div><strong>{r.garantiaVencida}</strong><span>con garantía vencida</span></div>
              <div><strong>{r.leasingVencido}</strong><span>con leasing vencido</span></div>
              <div><strong>{r.mayor5Anios}</strong><span>con más de 5 años</span></div>
              <div><strong>{r.conSolicitud}</strong><span>ya con solicitud de compra</span></div>
            </div>
          )}
          {!datos ? (
            <p className="nota suave">Cargando…</p>
          ) : datos.candidatos.length === 0 ? (
            <p className="nota suave">No hay equipos para renovar con este criterio.</p>
          ) : (
            <table className="tabla">
              <thead>
                <tr><th>Serial</th><th>Tipo y modelo</th><th>Estado</th><th>Regional</th><th>Ubicación</th><th>Fin de garantía / leasing</th><th>Motivo</th><th>Compra</th></tr>
              </thead>
              <tbody>
                {datos.candidatos.map((c) => (
                  <tr key={c.id} onClick={() => navigate(`/activos/${c.id}`)}>
                    <td>{c.serial}</td>
                    <td>{c.tipo}<br /><span className="suave">{[c.fabricante, c.modelo].filter(Boolean).join(" ")}</span></td>
                    <td>{ESTADOS[c.estado]}</td>
                    <td>{c.regional ?? "—"}</td>
                    <td>{c.tienda ?? c.responsable ?? "—"}</td>
                    <td className="sin-corte">{fecha(c.finGarantia)}{c.finLeasing && <><br /><span className="suave">Leasing {fecha(c.finLeasing)}</span></>}</td>
                    <td>{motivos(c)}</td>
                    <td onClick={(e) => e.stopPropagation()}>
                      {c.solicitud ? (
                        <Link to="/compras" className="mono">{c.solicitud}</Link>
                      ) : puedeSolicitar ? (
                        <Link to={`/compras?nueva=renovacion&serial=${encodeURIComponent(c.serial)}&tipo=${encodeURIComponent(c.tipo)}`}>Solicitar</Link>
                      ) : "—"}
                    </td>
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
