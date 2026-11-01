import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { leerExcel } from "../lib/excel.js";
import Encabezado from "../components/Encabezado.jsx";

// Columnas del reporte de monitoreo (Format y Number se guardan para el correo)
const COLUMNAS_CORTE = { "FORMAT": "formato", "HOST": "host", "NUMBER": "numero", "POS": "pos", "STATUS": "estado" };

// Fecha y hora de ahora en el formato del campo datetime-local (aaaa-mm-ddThh:mm)
function ahora() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

function Lista({ titulo, filas, clase = "" }) {
  if (!filas.length) return null;
  return (
    <div className="lista-corte">
      <h3 className={clase}>{titulo} ({filas.length})</h3>
      <ul>
        {filas.slice(0, 50).map((f, i) => <li key={i}>{f}</li>)}
        {filas.length > 50 && <li className="suave">… y {filas.length - 50} más</li>}
      </ul>
    </div>
  );
}

export default function CargarCorte() {
  const [fechaHora, setFechaHora] = useState(ahora());
  const [archivo, setArchivo] = useState("");
  const [filas, setFilas] = useState([]);
  const [revision, setRevision] = useState(null);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const navigate = useNavigate();

  async function revisar(lista, cuando = fechaHora) {
    setOcupado(true);
    setError("");
    setRevision(null);
    try {
      setRevision(await api("/pos/cortes/vista-previa", { metodo: "POST", datos: { fechaHora: cuando, archivo, filas: lista } }));
    } catch (err) {
      setError(err.message);
    } finally {
      setOcupado(false);
    }
  }

  async function elegirArchivo(e) {
    const elegido = e.target.files[0];
    e.target.value = "";
    if (!elegido) return;
    setArchivo(elegido.name);
    try {
      const leidas = await leerExcel(elegido, COLUMNAS_CORTE);
      setFilas(leidas);
      await revisar(leidas);
    } catch (err) {
      setFilas([]);
      setRevision(null);
      setError(err.message || "No se pudo leer el archivo. ¿Es un .xlsx?");
    }
  }

  function cambiarFecha(e) {
    setFechaHora(e.target.value);
    if (filas.length) revisar(filas, e.target.value);
  }

  async function guardar() {
    setOcupado(true);
    setError("");
    try {
      const r = await api("/pos/cortes", { metodo: "POST", datos: { fechaHora, archivo, filas } });
      const s = r.resumen;
      navigate("/pos", { replace: true, state: { aviso: `Corte guardado: ${s.enFalla} POS en falla (${s.nuevos} nuevos, ${s.persistentes} persistentes) y ${s.recuperados} recuperados.` } });
    } catch (err) {
      setError(err.message);
      setOcupado(false);
    }
  }

  const r = revision?.resumen;

  return (
    <>
      <Encabezado />
      <main className="contenido">
        <Link to="/pos" className="volver">← POS en falla</Link>
        <h1>Cargar corte</h1>
        <p className="suave">Sube el reporte de monitoreo tal como se descarga (columnas Host, Pos y Status). ITOM lo compara con el corte anterior.</p>

        <section className="tarjeta formulario">
          <label>
            Fecha y hora del corte
            <input type="datetime-local" required max={ahora()} value={fechaHora} onChange={cambiarFecha} />
          </label>
          <div className="archivo">
            <label>
              <span className="boton">Elegir archivo .xlsx</span>
              <input type="file" accept=".xlsx" onChange={elegirArchivo} disabled={ocupado} />
            </label>
            {archivo && <span className="suave">{archivo}</span>}
            {ocupado && <span className="suave">Revisando…</span>}
          </div>
          {error && <p className="error">{error}</p>}
        </section>

        {revision && (
          <section className="tarjeta tabla-contenedor">
            <div className="cifras">
              <div><strong>{r.enFalla}</strong><span>POS en falla</span></div>
              <div><strong>{r.nuevos}</strong><span>Nuevos</span></div>
              <div><strong>{r.persistentes}</strong><span>Persistentes</span></div>
              <div><strong>{r.recuperados}</strong><span>Recuperados</span></div>
              <div><strong>{r.tiendasTemporales}</strong><span>Tiendas en CT (cuentan, revisar BCT)</span></div>
              <div><strong>{r.tiendasCerradas}</strong><span>De tiendas cerradas CE (no cuentan)</span></div>
              <div><strong>{r.noEncontradas}</strong><span>Tiendas no encontradas</span></div>
            </div>
            <div className="listas-corte">
              <Lista titulo="Filas con error" clase="error" filas={revision.errores.map((e) => `Fila ${e.fila}: ${e.motivo}`)} />
              <Lista titulo="Tiendas que no están en ITOM (se omiten)" clase="aviso" filas={revision.noEncontradas.map((n) => `Fila ${n.fila}: ${n.host}`)} />
              <Lista titulo="⚠ Tiendas cerradas temporalmente (CT) con POS en falla: revisa si ya están activas en BCT" clase="aviso" filas={revision.temporales} />
              <Lista titulo="Nuevos" filas={revision.nuevos.map((n) => `${n.tienda} · POS ${n.pos} · ${n.estado}`)} />
              <Lista titulo="Recuperados" clase="ok" filas={revision.recuperados.map((n) => `${n.tienda} · POS ${n.pos}`)} />
            </div>
            <div className="pie">
              {r.conErrores > 0
                ? <span className="error">Corrige las filas con error y vuelve a cargar el archivo.</span>
                : <button onClick={guardar} disabled={ocupado}>{ocupado ? "Guardando…" : "Guardar corte"}</button>}
            </div>
          </section>
        )}
      </main>
    </>
  );
}