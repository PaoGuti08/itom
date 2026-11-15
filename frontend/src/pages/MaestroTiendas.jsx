import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import { leerExcel } from "../lib/excel.js";
import Encabezado from "../components/Encabezado.jsx";
import Ayuda, { IconoAdvertencia } from "../components/Ayuda.jsx";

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

// Detalle de una carga: una pestaña por lista, con su número. Los errores van primero, con ⚠.
function Detalle({ grupos }) {
  const conFilas = grupos.filter((g) => g.filas?.length);
  const [activa, setActiva] = useState(null);
  if (!conFilas.length) return null;
  const g = conFilas.find((x) => x.id === activa) ?? conFilas[0];
  return (
    <div className="detalle-carga">
      <div className="pestanas">
        {conFilas.map((x) => (
          <button key={x.id} type="button" className={`enlace pestana${x.id === g.id ? " activa" : ""}${x.error ? " con-error" : ""}`} onClick={() => setActiva(x.id)}>
            {x.error && <IconoAdvertencia />}
            {x.titulo} <span className="cuenta">{x.total ?? x.filas.length}</span>
          </button>
        ))}
        {g.ayuda && <Ayuda texto={g.ayuda} />}
      </div>
      <div className="tabla-scroll">
        <table className="tabla compacta">
          <thead><tr>{g.columnas.map((c) => <th key={c}>{c}</th>)}</tr></thead>
          <tbody>
            {g.filas.map((f, i) => <tr key={i}>{g.celdas(f).map((v, j) => <td key={j}>{v ?? "—"}</td>)}</tr>)}
          </tbody>
        </table>
      </div>
      {(g.total ?? 0) > g.filas.length && <p className="cuenta-filas">Se muestran {g.filas.length} de {g.total}.</p>}
    </div>
  );
}

const ERRORES = (lista, total) => ({ id: "errores", titulo: "Errores", error: true, filas: lista, total, columnas: ["Fila", "Motivo"], celdas: (f) => [f.fila, f.motivo] });
const CAMBIO = ["Código", "Tienda", "Antes", "Ahora"];
const celdasCambio = (f) => [f.codigo, f.nombre, f.anterior, f.nuevo];

function ResultadoSap({ r }) {
  const l = r.listas;
  return (
    <section className="tarjeta indicadores">
      <div className="cifras-principales">
        <div><strong>{r.leidas}</strong><span>Tiendas leídas</span></div>
        <div><strong>{r.nuevas}</strong><span>Nuevas</span></div>
        <div><strong>{r.actualizadas}</strong><span>Actualizadas</span></div>
        <div><strong>{r.trasladadas}</strong><span>Cambiaron de regional o código</span></div>
        <div><strong>{r.sinCambios}</strong><span>Sin cambios</span></div>
      </div>
      <Detalle grupos={[
        ERRORES(l.errores, r.errores),
        { id: "nuevas", titulo: "Nuevas", filas: l.nuevas, total: r.nuevas, columnas: ["Código", "Tienda", "Regional", "Estado"], celdas: (f) => [f.codigo, f.nombre, f.regional, f.estado] },
        { id: "omitidas", titulo: "Cerradas no cargadas", filas: l.omitidas, total: r.cerradasSinCentro,
          ayuda: "Tiendas cerradas (CE) de centros que ITOM no maneja. No son un error: no se cargan porque no tienen regional en ITOM.",
          columnas: ["Código", "Tienda", "Centro"], celdas: (f) => [f.codigo, f.nombre, f.centro] },
        { id: "traslados", titulo: "Cambiaron de regional o código", filas: l.trasladadas, total: r.trasladadas, columnas: CAMBIO, celdas: celdasCambio },
        { id: "estado", titulo: "Cambios de estado", filas: l.cambiosEstado, total: r.cambiosEstado, columnas: CAMBIO, celdas: celdasCambio },
        { id: "direcciones", titulo: "Direcciones por confirmar", filas: l.porConfirmar, total: r.direccionesPorConfirmar, columnas: ["Código", "Tienda", "En ITOM", "En SAP"], celdas: celdasCambio },
        { id: "faltan", titulo: "Abiertas que no vinieron", filas: l.faltan, total: r.faltan,
          ayuda: "Tiendas abiertas en ITOM que no están en este archivo. Revisa si el archivo está completo.",
          columnas: ["Código", "Tienda", "Estado"], celdas: (f) => [f.codigo, f.nombre, f.estado] },
      ]} />
    </section>
  );
}

function ResultadoBct({ r }) {
  const l = r.listas;
  return (
    <section className="tarjeta indicadores">
      <div className="cifras-principales">
        <div><strong>{r.leidas}</strong><span>Tiendas leídas</span></div>
        <div><strong>{r.puestos}</strong><span>Puestos POS actualizados</span></div>
        <div><strong>{r.ubicacion}</strong><span>Ubicación actualizada</span></div>
        <div><strong>{r.sinCambios}</strong><span>Sin cambios</span></div>
        <div><strong>{r.tiendasActivasSinCoordenadas}</strong><span>Abiertas sin coordenadas</span></div>
      </div>
      <Detalle grupos={[
        ERRORES(l.errores, r.errores),
        { id: "porConfirmar", titulo: "Coordenadas por confirmar", filas: l.porConfirmar, total: r.coordenadasPorConfirmar, columnas: ["Código", "Tienda", "En ITOM", "En BCT"], celdas: celdasCambio },
        { id: "revisar", titulo: "Coordenadas para revisar", filas: l.revisar, total: r.coordenadasParaRevisar,
          ayuda: "Coordenadas en 0 o fuera de Colombia. No se cargaron.",
          columnas: ["Fila", "Código", "Latitud", "Longitud"], celdas: (f) => [f.fila, f.codigo, f.latitud, f.longitud] },
        { id: "noEstan", titulo: "No están en ITOM", filas: l.noEstan, total: r.noEstanEnItom, columnas: ["Código"], celdas: (c) => [c] },
      ]} />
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
      <h2 className="titulo-tabla">Ubicaciones por confirmar <small>{filas.length}</small>
        <Ayuda texto="No se usan hasta que decidas. Si mantienes la actual, no se vuelve a preguntar." />
      </h2>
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
        <Link to="/consulta-tiendas" className="volver">← Tiendas</Link>
        <div className="titulo-pagina">
          <h1>Maestro de tiendas
            <Ayuda texto="Carga TiendasSAP y BCT. Para consultar las tiendas usa Tiendas." />
          </h1>
        </div>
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
            <h2>TiendasSAP <Ayuda texto="Estado, nombre, dirección, gerente, jefe de zona y traslados. Archivo .csv o .xlsx." /></h2>
            {resumen && <UltimaCarga carga={resumen.ultimaSap} />}
            <Cargar texto="Cargar TiendasSAP" columnas={COLUMNAS_SAP} ruta="/tiendas/sap" formatos=".csv,.xlsx" alTerminar={terminar("sap")} ocupado={ocupado} setOcupado={setOcupado} />
          </section>
          <section className="tarjeta carga-maestro">
            <h2>BCT <Ayuda texto="Puestos POS y ubicación: departamento, municipio, barrio y coordenadas. Archivo .xlsx." /></h2>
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