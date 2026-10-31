import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { leerExcel } from "../lib/excel.js";
import { ORIGENES, fecha, hoy } from "../formato.js";
import Encabezado from "../components/Encabezado.jsx";

const EQUIPO_VACIO = { tipo: "", modelo: "", serial: "" };

export default function ImportarDespachos() {
  const [modo, setModo] = useState("excel");
  const [origen, setOrigen] = useState("mayorista");
  const [nombreArchivo, setNombreArchivo] = useState("");
  const [filas, setFilas] = useState([]);
  const [revision, setRevision] = useState(null);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const navigate = useNavigate();

  // Datos del formulario manual: una guía con varios equipos
  const [regionales, setRegionales] = useState([]);
  const [tipos, setTipos] = useState([]);
  const [modelos, setModelos] = useState([]);
  const [guia, setGuia] = useState({ regional: "", guia: "", fecha: hoy() });
  const [equipos, setEquipos] = useState([{ ...EQUIPO_VACIO }]);

  useEffect(() => {
    Promise.all([api("/catalogos/regionales"), api("/catalogos/tipos"), api("/catalogos/modelos")])
      .then(([r, t, m]) => { setRegionales(r); setTipos(t); setModelos(m); })
      .catch((err) => setError(err.message));
  }, []);

  function limpiar() {
    setRevision(null);
    setError("");
  }

  function cambiarModo(nuevo) {
    setModo(nuevo);
    setOrigen(nuevo === "excel" ? "mayorista" : "compra_directa");
    setFilas([]);
    setNombreArchivo("");
    limpiar();
  }

  // Envía las filas al backend para que las revise sin guardar
  async function revisar(lista) {
    setOcupado(true);
    try {
      setRevision(await api("/despachos/vista-previa", { metodo: "POST", datos: { filas: lista, origen } }));
    } catch (err) {
      setError(err.message);
    } finally {
      setOcupado(false);
    }
  }

  async function elegirArchivo(e) {
    const archivo = e.target.files[0];
    e.target.value = ""; // permite volver a elegir el mismo archivo después de corregirlo
    if (!archivo) return;
    limpiar();
    setNombreArchivo(archivo.name);
    try {
      const leidas = await leerExcel(archivo);
      setFilas(leidas);
      await revisar(leidas);
    } catch (err) {
      setFilas([]);
      setError(err.message || "No se pudo leer el archivo. ¿Es un .xlsx?");
    }
  }

  function revisarManual(e) {
    e.preventDefault();
    limpiar();
    const lista = equipos.map((eq, i) => ({ fila: i + 1, ...guia, ...eq }));
    setFilas(lista);
    revisar(lista);
  }

  const cambiarEquipo = (i, campo) => (e) => {
    setEquipos(equipos.map((eq, j) => (j === i ? { ...eq, [campo]: e.target.value } : eq)));
    setRevision(null);
  };

  async function importar() {
    setOcupado(true);
    setError("");
    try {
      const r = await api("/despachos/importar", { metodo: "POST", datos: { filas, origen } });
      navigate("/despachos", { replace: true, state: { aviso: `Se crearon ${r.despachos} despacho(s) con ${r.equipos} equipo(s). Ya se avisó a las regionales.` } });
    } catch (err) {
      setError(err.message);
      setOcupado(false);
    }
  }

  const sinErrores = revision && revision.resumen.conErrores === 0;

  return (
    <>
      <Encabezado />
      <main className="contenido">
        <Link to="/despachos" className="volver">← Despachos</Link>
        <h1>Registrar despachos</h1>
        <p className="suave">Los equipos quedan en camino al CEDI de cada regional. Se vuelven activos cuando la regional confirma que llegaron.</p>

        <div className="pestanas">
          <button className={modo === "excel" ? "" : "secundario"} onClick={() => cambiarModo("excel")}>Desde Excel</button>
          <button className={modo === "manual" ? "" : "secundario"} onClick={() => cambiarModo("manual")}>Ingresar manualmente</button>
        </div>

        <section className="tarjeta formulario">
          <label>
            Origen de la compra
            <select value={origen} onChange={(e) => { setOrigen(e.target.value); setRevision(null); }}>
              <option value="mayorista">{ORIGENES.mayorista}</option>
              <option value="compra_directa">{ORIGENES.compra_directa}</option>
            </select>
          </label>

          {modo === "excel" ? (
            <>
              <p className="suave">
                El archivo debe tener estas columnas: regional, guia, fecha de despacho, tipo de activo, modelo y serial.{" "}
                <a href="/plantilla-despachos.xlsx" download>Descargar plantilla</a>
              </p>
              <label className="archivo">
                <span className="boton">Elegir archivo .xlsx</span>
                <input type="file" accept=".xlsx" onChange={elegirArchivo} disabled={ocupado} />
                {nombreArchivo && <span className="suave">{nombreArchivo} · {filas.length} fila(s)</span>}
              </label>
            </>
          ) : (
            <form onSubmit={revisarManual}>
              <div className="fila">
                <label>
                  Regional
                  <select required value={guia.regional} onChange={(e) => { setGuia({ ...guia, regional: e.target.value }); setRevision(null); }}>
                    <option value="">Seleccione…</option>
                    {regionales.map((r) => <option key={r.id} value={r.abreviacion}>{r.abreviacion} · {r.nombre}</option>)}
                  </select>
                </label>
                <label>
                  Guía
                  <input required maxLength={40} value={guia.guia} onChange={(e) => { setGuia({ ...guia, guia: e.target.value }); setRevision(null); }} />
                </label>
                <label>
                  Fecha de despacho
                  <input type="date" required max={hoy()} value={guia.fecha} onChange={(e) => { setGuia({ ...guia, fecha: e.target.value }); setRevision(null); }} />
                </label>
              </div>

              <h2>Equipos</h2>
              {equipos.map((eq, i) => (
                <div className="fila equipo" key={i}>
                  <label>
                    Tipo de activo
                    <select required value={eq.tipo} onChange={cambiarEquipo(i, "tipo")}>
                      <option value="">Seleccione…</option>
                      {tipos.map((t) => <option key={t.id} value={t.nombre}>{t.nombre}</option>)}
                    </select>
                  </label>
                  <label>
                    Modelo
                    <input required list={`modelos-${i}`} value={eq.modelo} onChange={cambiarEquipo(i, "modelo")} />
                    <datalist id={`modelos-${i}`}>
                      {modelos.filter((m) => m.tipo.nombre === eq.tipo).map((m) => <option key={m.id} value={m.modelo} />)}
                    </datalist>
                  </label>
                  <label>
                    Serial
                    <input required maxLength={40} value={eq.serial} onChange={cambiarEquipo(i, "serial")} />
                  </label>
                  <button
                    type="button" className="enlace" disabled={equipos.length === 1}
                    onClick={() => { setEquipos(equipos.filter((_, j) => j !== i)); setRevision(null); }}
                  >
                    Quitar
                  </button>
                </div>
              ))}
              <div className="acciones">
                <button type="button" className="secundario" onClick={() => setEquipos([...equipos, { ...EQUIPO_VACIO, tipo: equipos.at(-1).tipo }])}>
                  Agregar equipo
                </button>
                <button disabled={ocupado}>Revisar</button>
              </div>
            </form>
          )}

          {error && <p className="error">{error}</p>}
        </section>

        {revision && (
          <section className="tarjeta tabla-contenedor">
            <div className="resumen">
              <span><strong>{revision.resumen.filas}</strong> equipo(s)</span>
              <span><strong>{revision.resumen.despachos}</strong> despacho(s)</span>
              {revision.resumen.modelosNuevos > 0 && <span><strong>{revision.resumen.modelosNuevos}</strong> modelo(s) nuevo(s)</span>}
              {revision.resumen.conErrores > 0
                ? <span className="error"><strong>{revision.resumen.conErrores}</strong> fila(s) con errores: {modo === "excel" ? "corrija el archivo y vuelva a cargarlo" : "corrija los datos y revise de nuevo"}</span>
                : <span className="ok">Todo listo para importar</span>}
            </div>
            <table className="tabla revision">
              <thead>
                <tr><th>Fila</th><th>Regional</th><th>Guía</th><th>Fecha</th><th>Tipo</th><th>Modelo</th><th>Serial</th><th>Revisión</th></tr>
              </thead>
              <tbody>
                {revision.filas.map((f) => (
                  <tr key={f.fila} className={f.errores.length ? "con-error" : ""}>
                    <td>{f.fila}</td>
                    <td>{f.regional}</td>
                    <td className="mono">{f.guia}</td>
                    <td>{f.fecha ? fecha(f.fecha) : "—"}</td>
                    <td>{f.tipo}</td>
                    <td>{f.modelo}</td>
                    <td className="mono">{f.serial}</td>
                    <td>
                      {f.errores.map((m) => <div key={m} className="error">{m}</div>)}
                      {f.avisos.map((m) => <div key={m} className="aviso">{m}</div>)}
                      {!f.errores.length && !f.avisos.length && <span className="ok">Bien</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {sinErrores && (
              <div className="pie">
                <button onClick={importar} disabled={ocupado}>
                  {ocupado ? "Importando…" : `Importar ${revision.resumen.filas} equipo(s)`}
                </button>
              </div>
            )}
          </section>
        )}
      </main>
    </>
  );
}