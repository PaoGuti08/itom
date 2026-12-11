import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { leerExcel, descargarExcel } from "../lib/excel.js";
import Encabezado from "../components/Encabezado.jsx";

// Importar la exportación de Intune (RF03, CU03).
// Las columnas se reconocen por su nombre en inglés o en español, como las descarga Intune.
const COLUMNAS = {
  "SERIAL NUMBER": "serial", "SERIAL": "serial", "NUMERO DE SERIE": "serial",
  "IMEI": "imei",
  "PRIMARY USER UPN": "usuario", "USER PRINCIPAL NAME": "usuario", "PRIMARY USER EMAIL ADDRESS": "usuario", "UPN": "usuario", "USUARIO PRINCIPAL": "usuario",
  "LAST CHECK-IN": "ultimoIngreso", "LAST CHECK IN": "ultimoIngreso", "LAST SYNC DATETIME": "ultimoIngreso", "ULTIMA SINCRONIZACION": "ultimoIngreso",
  "DEVICE NAME": "nombre", "NOMBRE DEL DISPOSITIVO": "nombre",
  "MODEL": "modelo", "MODELO": "modelo",
};

const PESTANAS = [
  ["soloIntune", "Solo en Intune", "Equipos de Intune que no están en ITOM: hay que registrar su entrada o revisar el serial.",
    [["Fila", "fila", 8], ["Serial", "serial", 22], ["IMEI", "imei", 18], ["Nombre", "nombre", 22], ["Modelo", "modelo", 22], ["Usuario", "usuario", 30]]],
  ["faltanEnIntune", "Faltan en Intune", "Computadores y celulares activos en ITOM que no aparecen en el archivo.",
    [["Serial", "serial", 22], ["Tipo", "tipo", 22], ["Modelo", "modelo", 22], ["Estado", "estado", 12], ["Regional", "regional", 10], ["Responsable", "responsable", 30]]],
  ["diferencias", "Diferencias", "Datos de Intune que no coinciden con ITOM. No se cambian: hay que revisarlos.",
    [["Fila", "fila", 8], ["Serial", "serial", 22], ["Diferencia", "motivo", 60]]],
  ["duplicados", "Duplicados del archivo", "Seriales repetidos dentro del archivo: se tomó la primera fila.",
    [["Fila", "fila", 8], ["Serial", "serial", 22], ["Primera fila", "primeraFila", 12]]],
  ["sinSerial", "Sin serial", "Filas sin serial o con un valor de relleno (por ejemplo «System Serial Number»).",
    [["Fila", "fila", 8], ["Valor", "serial", 30]]],
];

export default function ImportarIntune() {
  const [archivo, setArchivo] = useState("");
  const [filas, setFilas] = useState([]);
  const [reporte, setReporte] = useState(null);
  const [pestana, setPestana] = useState("soloIntune");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const navigate = useNavigate();

  async function enviar(lista, confirmar = false) {
    setOcupado(true);
    setError("");
    try {
      setReporte(await api("/intune", { metodo: "POST", datos: { archivo, filas: lista, confirmar } }));
    } catch (err) {
      setError(err.message);
    } finally {
      setOcupado(false);
    }
  }

  async function elegir(e) {
    const a = e.target.files[0];
    e.target.value = "";
    if (!a) return;
    setReporte(null);
    setError("");
    try {
      const leidas = await leerExcel(a, COLUMNAS, { opcionales: Object.keys(COLUMNAS), conHora: true });
      if (!leidas.some((f) => f.serial)) throw new Error("No se encontró la columna Serial number");
      setArchivo(a.name);
      setFilas(leidas);
      await enviar(leidas);
    } catch (err) {
      setError(err.message || "No se pudo leer el archivo");
    }
  }

  function descargar() {
    descargarExcel(`Conciliacion Intune ${new Date().toISOString().slice(0, 10)}.xlsx`, PESTANAS.map(([clave, nombre, , cols]) => ({
      nombre, filas: reporte[clave], columnas: cols.map(([titulo, campo, ancho]) => ({ titulo, ancho, valor: (f) => f[campo] })),
    })));
  }

  const r = reporte?.resumen;
  const actual = PESTANAS.find((p) => p[0] === pestana);

  return (
    <>
      <Encabezado />
      <main className="contenido">
        <button className="volver enlace" onClick={() => navigate(-1)}>← Volver</button>
        <h1>Importar Intune</h1>
        <p className="suave">
          Sube la exportación de dispositivos de Intune (.xlsx o .csv). ITOM normaliza seriales e IMEI, muestra los duplicados y
          las diferencias con el inventario y, al confirmar, actualiza el último inicio de sesión de cada equipo. No crea activos:
          los equipos que solo están en Intune quedan en el reporte para registrarlos.
        </p>

        <section className="tarjeta formulario">
          <label>
            Archivo de Intune
            <input type="file" accept=".xlsx,.csv" onChange={elegir} disabled={ocupado} />
          </label>
          {ocupado && <p className="suave">Revisando {filas.length.toLocaleString("es-CO")} filas...</p>}
          {error && <p className="error">{error}</p>}
        </section>

        {r && (
          <>
            <section className="tarjeta">
              <h2>{reporte.confirmado ? `Listo: ${reporte.actualizados.toLocaleString("es-CO")} equipos actualizados` : `Vista previa de ${archivo}`}</h2>
              <div className="cifras-intune">
                {[[r.filas, "Filas del archivo"], [r.coinciden, "Coinciden con ITOM"], [r.actualizar, "Se actualizan"], [r.soloIntune, "Solo en Intune"],
                  [r.faltanEnIntune, "Faltan en Intune"], [r.duplicados, "Duplicados"], [r.sinSerial, "Sin serial"], [r.diferencias, "Diferencias"],
                  [r.conciliacion == null ? "—" : `${r.conciliacion} %`, "Conciliados"]].map(([v, t]) => (
                  <div key={t}><b>{typeof v === "number" ? v.toLocaleString("es-CO") : v}</b><span>{t}</span></div>
                ))}
              </div>
              <div className="acciones">
                {!reporte.confirmado && (
                  <button onClick={() => enviar(filas, true)} disabled={ocupado || !r.actualizar}>
                    Confirmar y actualizar {r.actualizar.toLocaleString("es-CO")} equipos
                  </button>
                )}
                <button className="secundario" onClick={descargar}>Descargar reporte en Excel</button>
              </div>
            </section>

            <section className="tarjeta">
              <div className="pestanas">
                {PESTANAS.map(([clave, nombre]) => (
                  <button key={clave} type="button" className={`enlace pestana${clave === pestana ? " activa" : ""}`} onClick={() => setPestana(clave)}>
                    {nombre} <span className="cuenta">{(r[clave] ?? reporte[clave].length).toLocaleString("es-CO")}</span>
                  </button>
                ))}
              </div>
              <p className="suave">{actual[2]}</p>
              {reporte[pestana].length === 0 ? <p className="suave">Nada por revisar.</p> : (
                <div className="tabla-scroll">
                  <table className="tabla compacta">
                    <thead><tr>{actual[3].map(([t]) => <th key={t}>{t}</th>)}</tr></thead>
                    <tbody>
                      {reporte[pestana].slice(0, 300).map((f, i) => (
                        <tr key={i}>{actual[3].map(([t, c]) => <td key={t} className={c === "serial" ? "mono" : undefined}>{f[c] ?? "—"}</td>)}</tr>
                      ))}
                    </tbody>
                  </table>
                  {reporte[pestana].length > 300 && <p className="suave">Se muestran 300; el Excel trae hasta 1.000 por pestaña.</p>}
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </>
  );
}
