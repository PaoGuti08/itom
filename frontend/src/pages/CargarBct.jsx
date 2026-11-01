import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import { leerExcel } from "../lib/excel.js";
import Encabezado from "../components/Encabezado.jsx";

// Solo se leen estas tres columnas de la descarga de BCT; las demás no salen del computador
const COLUMNAS_BCT = { "COD_TIENDA": "codigo", "ESTADO": "estado", "PUESTOS_POS": "puestos" };

export default function CargarBct() {
  const [archivo, setArchivo] = useState("");
  const [resultado, setResultado] = useState(null);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

  async function elegirArchivo(e) {
    const elegido = e.target.files[0];
    e.target.value = "";
    if (!elegido) return;
    setArchivo(elegido.name);
    setResultado(null);
    setError("");
    setOcupado(true);
    try {
      const filas = await leerExcel(elegido, COLUMNAS_BCT);
      setResultado(await api("/pos/tiendas-bct", { metodo: "POST", datos: { filas } }));
    } catch (err) {
      setError(err.message || "No se pudo leer el archivo. ¿Es un .xlsx?");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <>
      <Encabezado />
      <main className="contenido">
        <Link to="/pos" className="volver">← POS en falla</Link>
        <h1>Maestro de tiendas (BCT)</h1>
        <p className="suave">
          Sube la descarga semanal de BCT. ITOM actualiza el estado (AC, CT, CE) y los puestos POS de las tiendas que ya tiene.
          Del archivo solo se leen las columnas COD_TIENDA, ESTADO y PUESTOS_POS; las demás no se leen ni se envían.
        </p>

        <section className="formulario tarjeta">
          <div className="archivo">
            <label className="boton">
              {ocupado ? "Cargando…" : "Elegir archivo .xlsx"}
              <input type="file" accept=".xlsx" onChange={elegirArchivo} disabled={ocupado} />
            </label>
            {archivo && <span className="suave">{archivo}</span>}
          </div>
          {error && <p className="error">{error}</p>}
        </section>

        {resultado && (
          <section className="tarjeta">
            <div className="cifras">
              <div><strong>{resultado.actualizadas}</strong><span>Tiendas actualizadas</span></div>
              <div><strong>{resultado.sinCambios}</strong><span>Sin cambios</span></div>
              <div><strong>{resultado.noEstanEnItom}</strong><span>No están en ITOM</span></div>
              <div><strong>{resultado.errores.length}</strong><span>Filas con error</span></div>
              <div><strong>{resultado.tiendasActivasSinPuestos}</strong><span>Tiendas activas sin puestos POS</span></div>
            </div>
            <div className="listas-corte">
              {resultado.errores.length > 0 && (
                <div className="lista-corte">
                  <h3>Filas con error</h3>
                  <ul>{resultado.errores.map((e) => <li key={e.fila}>Fila {e.fila}: {e.motivo}</li>)}</ul>
                </div>
              )}
              {resultado.ejemplosNoEstan.length > 0 && (
                <div className="lista-corte">
                  <h3>Algunas tiendas que no están en ITOM</h3>
                  <ul>{resultado.ejemplosNoEstan.map((c) => <li key={c}>{c}</li>)}</ul>
                </div>
              )}
            </div>
          </section>
        )}
      </main>
    </>
  );
}