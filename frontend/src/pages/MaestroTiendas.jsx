import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import { leerExcel } from "../lib/excel.js";
import Encabezado from "../components/Encabezado.jsx";

// Solo se envían estas columnas; las demás no salen del computador.
// TiendasSAP se puede cargar como .csv (como se descarga) o como .xlsx.
const COLUMNAS_SAP = {
  "NOMBRE_LARGO": "nombre",
  "COD_TIENDA": "codigo",
  "CLIENTE": "cliente",
  "ESTADO": "estado",
  "FECHA_APERTURA": "apertura",
  "DIRECCION": "direccion",
  "GERENTE": "gerente",
  "JEFE_ZONA": "jefeZona",
};
// BCT (Kobi_Full) trae usuarios y contraseñas: de ahí solo se envían el código, los puestos POS y la ubicación
const COLUMNAS_BCT = {
  "COD_TIENDA": "codigo",
  "PUESTOS_POS": "puestos",
  "DEPARTAMENTO": "departamento",
  "CIUDAD": "municipio",
  "BARRIO": "barrio",
  "LATITUD": "latitud",
  "LONGITUD": "longitud",
};

const fechaHora = (valor) =>
  new Date(valor).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Bogota" });

// Última carga de un tipo: "1 nov 2026, 8:10 a. m. · Nombre · archivo.xlsx"
function UltimaCarga({ carga }) {
  if (!carga) return <p className="nota-carga">Aún no se ha cargado.</p>;
  return (
    <p className="nota-carga">
      Última carga: {fechaHora(carga.cargadaEn)} · {carga.autor.nombre}
      <br />
      <span>{carga.archivo}</span>
    </p>
  );
}

// Botón para elegir el archivo; al elegirlo lo lee y lo envía
function Cargar({ texto, columnas, ruta, formatos, alTerminar, ocupado, setOcupado }) {
  const [error, setError] = useState("");

  async function elegir(e) {
    const archivo = e.target.files[0];
    e.target.value = "";
    if (!archivo) return;
    setError("");
    setOcupado(ruta);
    try {
      const filas = await leerExcel(archivo, columnas);
      alTerminar(await api(ruta, { metodo: "POST", datos: { archivo: archivo.name, filas } }));
    } catch (err) {
      setError(err.message || `No se pudo leer el archivo. ¿Es ${formatos}?`);
    } finally {
      setOcupado("");
    }
  }

  return (
    <>
      <div className="archivo">
        <label className="boton">
          {ocupado === ruta ? "Cargando…" : texto}
          <input type="file" accept={formatos} onChange={elegir} disabled={Boolean(ocupado)} />
        </label>
      </div>
      {error && <p className="error">{error}</p>}
    </>
  );
}

// Lista corta dentro del resultado (no se muestra si está vacía)
function Lista({ titulo, filas, texto, clase }) {
  if (!filas?.length) return null;
  return (
    <div className="lista-corte">
      <h3 className={clase}>{titulo}</h3>
      <ul>{filas.map((f, i) => <li key={i}>{texto(f)}</li>)}</ul>
    </div>
  );
}

function ResultadoSap({ r }) {
  return (
    <section className="tarjeta indicadores">
      <div className="cifras-principales">
        <div><strong>{r.leidas}</strong><span>Tiendas leídas</span></div>
        <div><strong>{r.actualizadas}</strong><span>Actualizadas</span></div>
        <div><strong>{r.nuevas}</strong><span>Nuevas</span></div>
        <div><strong>{r.trasladadas}</strong><span>Cambiaron de regional o código</span></div>
        <div><strong>{r.sinCambios}</strong><span>Sin cambios</span></div>
      </div>
      <div className="cifras-secundarias">
        <div><strong>{r.cambiosEstado}</strong><span>Cambios de estado</span></div>
        <div><strong>{r.direccionesPorConfirmar}</strong><span>Direcciones por confirmar</span></div>
        <div><strong>{r.cambiosGerente}</strong><span>Cambios de gerente o jefe de zona</span></div>
        <div><strong>{r.faltan}</strong><span>Abiertas en ITOM que no vinieron</span></div>
        <div><strong>{r.errores}</strong><span>Filas con error</span></div>
      </div>
      {(r.nuevasCerradas > 0 || r.cerradasSinCentro > 0) && (
        <p className="nota suave">
          {r.nuevasCerradas > 0 && `De las nuevas, ${r.nuevasCerradas} ya estaban cerradas (CE). `}
          {r.cerradasSinCentro > 0 && `${r.cerradasSinCentro} cerrada(s) no se cargaron porque son de centros que ITOM no maneja.`}
        </p>
      )}
      <div className="listas-corte">
        <Lista titulo="Tiendas nuevas" filas={r.listas.nuevas} texto={(f) => `${f.codigo} ${f.nombre} · ${f.regional} · ${f.estado}`} />
        <Lista titulo="Cambiaron de regional o código" filas={r.listas.trasladadas} texto={(f) => `${f.nombre}: ${f.anterior} → ${f.nuevo}`} />
        <Lista titulo="Cambios de estado" filas={r.listas.cambiosEstado} texto={(f) => `${f.codigo} ${f.nombre}: ${f.anterior} → ${f.nuevo}`} />
        <Lista titulo="Direcciones por confirmar" clase="aviso" filas={r.listas.porConfirmar} texto={(f) => `${f.codigo} ${f.nombre}: ${f.anterior} → ${f.nuevo}`} />
        <Lista titulo="Abiertas que no vinieron" clase="aviso" filas={r.listas.faltan} texto={(f) => `${f.codigo} ${f.nombre} · ${f.estado}`} />
        <Lista titulo="Filas con error" clase="error" filas={r.listas.errores} texto={(f) => `Fila ${f.fila}: ${f.motivo}`} />
      </div>
    </section>
  );
}

function ResultadoBct({ r }) {
  return (
    <section className="tarjeta indicadores">
      <div className="cifras-principales">
        <div><strong>{r.leidas}</strong><span>Tiendas leídas</span></div>
        <div><strong>{r.puestos}</strong><span>Puestos POS actualizados</span></div>
        <div><strong>{r.ubicacion}</strong><span>Ubicación actualizada</span></div>
        <div><strong>{r.sinCambios}</strong><span>Sin cambios</span></div>
        <div><strong>{r.noEstanEnItom}</strong><span>No están en ITOM</span></div>
      </div>
      <div className="cifras-secundarias">
        <div><strong>{r.coordenadasPorConfirmar}</strong><span>Coordenadas por confirmar</span></div>
        <div><strong>{r.coordenadasParaRevisar}</strong><span>Coordenadas para revisar</span></div>
        <div><strong>{r.tiendasActivasSinPuestos}</strong><span>Abiertas sin puestos POS</span></div>
        <div><strong>{r.tiendasActivasSinCoordenadas}</strong><span>Abiertas sin coordenadas</span></div>
        <div><strong>{r.errores}</strong><span>Filas con error</span></div>
      </div>
      <div className="listas-corte">
        <Lista titulo="Coordenadas por confirmar" clase="aviso" filas={r.listas.porConfirmar} texto={(f) => `${f.codigo} ${f.nombre}: ${f.anterior} → ${f.nuevo}`} />
        <Lista titulo="Coordenadas para revisar (en 0 o fuera de Colombia)" clase="aviso" filas={r.listas.revisar} texto={(f) => `Fila ${f.fila} · ${f.codigo}: ${f.latitud}, ${f.longitud}`} />
        <Lista titulo="No están en ITOM" filas={r.listas.noEstan} texto={(c) => c} />
        <Lista titulo="Filas con error" clase="error" filas={r.listas.errores} texto={(f) => `Fila ${f.fila}: ${f.motivo}`} />
      </div>
    </section>
  );
}

// Lo que se muestra en cada celda: la dirección, o las coordenadas con su enlace a Google Maps
function Ubicacion({ texto, mapa }) {
  if (!texto) return <span className="suave">Sin dato</span>;
  if (!mapa) return texto;
  return (
    <>
      <span className="coordenadas">{texto.replace(",", ", ")}</span>
      <a className="mapa" href={mapa} target="_blank" rel="noreferrer">Ver en Maps ↗</a>
    </>
  );
}

// Direcciones (de SAP) y coordenadas (de BCT) distintas a las de ITOM: no se usan hasta que el gestor decida
function PorConfirmar({ filas, alResolver }) {
  const [ocupada, setOcupada] = useState(null);
  const [error, setError] = useState("");

  async function resolver(fila, usar) {
    setError("");
    setOcupada(fila.id);
    try {
      const r = await api(`/tiendas/ubicaciones/${fila.id}`, { metodo: "POST", datos: { usar } });
      alResolver(r.mensaje);
    } catch (err) {
      setError(err.message);
    } finally {
      setOcupada(null);
    }
  }

  return (
    <section className="tarjeta tabla-contenedor por-confirmar">
      <h2 className="titulo-tabla">Ubicaciones por confirmar <small>{filas.length}</small></h2>
      <p className="nota suave">No se usan hasta que decidas. Si mantienes la actual, no se vuelve a preguntar.</p>
      {error && <p className="error nota">{error}</p>}
      <table className="tabla fija">
        <colgroup>
          <col style={{ width: "17%" }} /><col style={{ width: "10%" }} /><col style={{ width: "17%" }} />
          <col style={{ width: "17%" }} /><col style={{ width: "11%" }} /><col style={{ width: "28%" }} />
        </colgroup>
        <thead>
          <tr><th>Tienda</th><th>Qué</th><th>En ITOM</th><th>Propuesta</th><th>Desde</th><th></th></tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.id}>
              <td>{f.codigo} {f.tienda}</td>
              <td className="suave">{f.campo === "coordenadas" ? "Coordenadas (BCT)" : "Dirección (SAP)"}</td>
              <td><Ubicacion texto={f.actual} mapa={f.mapaActual} /></td>
              <td className="propuesta"><Ubicacion texto={f.propuesta} mapa={f.mapaPropuesta} /></td>
              <td className="suave">{fechaHora(f.detectadaEn)}</td>
              <td className="celda-acciones">
                <div className="acciones-fila">
                  <button className="pequeno" disabled={ocupada === f.id} onClick={() => resolver(f, "nueva")}>Usar la propuesta</button>
                  <button className="secundario pequeno" disabled={ocupada === f.id} onClick={() => resolver(f, "actual")}>Mantener la actual</button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export default function MaestroTiendas() {
  const [resumen, setResumen] = useState(null);
  const [resultado, setResultado] = useState(null); // { tipo: "sap" | "bct", datos }
  const [ocupado, setOcupado] = useState("");
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");

  function cargarResumen() {
    api("/tiendas/resumen").then(setResumen).catch((err) => setError(err.message));
  }
  useEffect(cargarResumen, []);

  const terminar = (tipo) => (datos) => {
    setAviso("");
    setResultado({ tipo, datos });
    cargarResumen();
  };
  const resuelta = (mensaje) => {
    setAviso(mensaje);
    cargarResumen();
  };

  return (
    <>
      <Encabezado />
      <main className="contenido">
        <Link to="/administracion" className="volver">← Administración</Link>
        <h1>Maestro de tiendas</h1>
        <p className="suave">Estado, regional, ubicación y puestos POS de cada tienda.</p>
        {error && <p className="error">{error}</p>}
        {aviso && <p className="aviso-ok">{aviso}</p>}

        {resumen && (
          <section className="tarjeta indicadores">
            <div className="cifras-secundarias sin-borde">
              <div><strong>{resumen.tiendas.AC}</strong><span>Activas (AC)</span></div>
              <div><strong>{resumen.tiendas.CT}</strong><span>Cerradas temporalmente (CT)</span></div>
              <div><strong>{resumen.tiendas.CE}</strong><span>Cerradas (CE)</span></div>
              <div><strong>{resumen.activasSinPuestos}</strong><span>Abiertas sin puestos POS</span></div>
              <div><strong>{resumen.activasSinCoordenadas}</strong><span>Abiertas sin coordenadas</span></div>
            </div>
          </section>
        )}

        {resumen?.porConfirmar.length > 0 && <PorConfirmar filas={resumen.porConfirmar} alResolver={resuelta} />}

        <div className="dos-columnas">
          <section className="tarjeta carga-maestro">
            <h2>TiendasSAP</h2>
            <p className="suave">Estado, nombre, dirección, gerente, jefe de zona y traslados. Archivo .csv o .xlsx.</p>
            {resumen && <UltimaCarga carga={resumen.ultimaSap} />}
            <Cargar texto="Cargar TiendasSAP" columnas={COLUMNAS_SAP} ruta="/tiendas/sap" formatos=".csv,.xlsx" alTerminar={terminar("sap")} ocupado={ocupado} setOcupado={setOcupado} />
          </section>
          <section className="tarjeta carga-maestro">
            <h2>BCT</h2>
            <p className="suave">Puestos POS y ubicación: departamento, municipio, barrio y coordenadas.</p>
            {resumen && <UltimaCarga carga={resumen.ultimaBct} />}
            <Cargar texto="Cargar BCT" columnas={COLUMNAS_BCT} ruta="/tiendas/bct" formatos=".xlsx" alTerminar={terminar("bct")} ocupado={ocupado} setOcupado={setOcupado} />
          </section>
        </div>

        {resultado && (
          <>
            <h2 className="semana">Resultado de la carga de {resultado.tipo === "sap" ? "TiendasSAP" : "BCT"}</h2>
            {resultado.tipo === "sap" ? <ResultadoSap r={resultado.datos} /> : <ResultadoBct r={resultado.datos} />}
          </>
        )}

        {resumen && (
          <section className="tarjeta tabla-contenedor ultimos-cambios">
            <h2 className="titulo-tabla">Últimos cambios</h2>
            {resumen.cambios.length === 0 ? (
              <p className="nota suave">Todavía no hay cambios registrados.</p>
            ) : (
              <table className="tabla fija">
                <thead>
                  <tr><th>Fecha</th><th>Tienda</th><th>Qué cambió</th><th>Antes</th><th>Ahora</th><th>Origen</th></tr>
                </thead>
                <tbody>
                  {resumen.cambios.map((c) => (
                    <tr key={c.id}>
                      <td>{fechaHora(c.fecha)}</td>
                      <td>{c.codigo} {c.tienda}</td>
                      <td>{c.campo}</td>
                      <td className="suave">{c.anterior}</td>
                      <td>{c.nuevo}</td>
                      <td className="suave">{c.origen}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        )}
      </main>
    </>
  );
}