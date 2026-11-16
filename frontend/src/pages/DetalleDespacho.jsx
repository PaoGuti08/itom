import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api.js";
import { ORIGENES, RECEPCION, ROLES_REGISTRO, fecha, hoy } from "../formato.js";
import Encabezado from "../components/Encabezado.jsx";
import { useSesion } from "../sesion.jsx";

const CHECKLIST = [
  ["sinDanos", "Llegó sin daños"],
  ["funciona", "Enciende y funciona"],
  ["accesoriosCompletos", "Accesorios completos"],
];

// Checklist de un equipo: si todo está bien se crea el activo en el CEDI
function Recepcion({ item, minimo, alTerminar, alCancelar }) {
  const [datos, setDatos] = useState({
    llego: true, sinDanos: true, funciona: true, accesoriosCompletos: true, observaciones: "", fecha: hoy(),
  });
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);

  const todoBien = datos.llego && CHECKLIST.every(([c]) => datos[c]);
  const resultado = !datos.llego ? "faltante" : todoBien ? "recibido" : "danado";
  const marcar = (campo) => (e) => setDatos({ ...datos, [campo]: e.target.checked });

  async function guardar(e) {
    e.preventDefault();
    setError("");
    setGuardando(true);
    try {
      await api(`/despachos/items/${item.id}/recepcion`, { metodo: "POST", datos });
      alTerminar();
    } catch (err) {
      setError(err.message);
      setGuardando(false);
    }
  }

  return (
    <form className="recepcion" onSubmit={guardar}>
      <div className="opciones">
        <label className="opcion"><input type="checkbox" checked={datos.llego} onChange={marcar("llego")} /> El equipo llegó</label>
        {datos.llego && CHECKLIST.map(([campo, texto]) => (
          <label className="opcion" key={campo}><input type="checkbox" checked={datos[campo]} onChange={marcar(campo)} /> {texto}</label>
        ))}
      </div>
      <div className="fila">
        <label>
          Fecha de recepción
          <input type="date" required min={minimo} max={hoy()} value={datos.fecha} onChange={(e) => setDatos({ ...datos, fecha: e.target.value })} />
        </label>
        <label>
          Observaciones {resultado === "recibido" && <span className="suave">(opcional)</span>}
          <input
            required={resultado !== "recibido"}
            maxLength={500}
            placeholder={resultado === "recibido" ? "" : "Describa qué pasó con el equipo"}
            value={datos.observaciones}
            onChange={(e) => setDatos({ ...datos, observaciones: e.target.value })}
          />
        </label>
      </div>
      <p className={resultado === "recibido" ? "ok" : "error"}>
        {resultado === "recibido" && "Quedará como activo en bodega del CEDI."}
        {resultado === "danado" && "Quedará como dañado para devolución. Se avisará a los gestores."}
        {resultado === "faltante" && "Quedará como faltante. Se avisará a los gestores."}
      </p>
      {error && <p className="error">{error}</p>}
      <div className="acciones">
        <button disabled={guardando}>{guardando ? "Guardando…" : "Confirmar"}</button>
        <button type="button" className="enlace" onClick={alCancelar}>Cancelar</button>
      </div>
    </form>
  );
}

export default function DetalleDespacho() {
  const { id } = useParams();
  const [despacho, setDespacho] = useState(null);
  const [abierto, setAbierto] = useState(null);
  const [error, setError] = useState("");
  const { usuario } = useSesion();

  function cargar() {
    api(`/despachos/${id}`).then(setDespacho).catch((err) => setError(err.message));
  }
  useEffect(cargar, [id]);

  if (error) return (<><Encabezado /><main className="contenido"><p className="error">{error}</p></main></>);
  if (!despacho) return (<><Encabezado /><main className="contenido"><p className="suave">Cargando…</p></main></>);

  const puedeRecibir = ROLES_REGISTRO.includes(usuario.rol);
  const minimo = despacho.fechaDespacho.slice(0, 10);

  return (
    <>
      <Encabezado />
      <main className="contenido">
        <Link to="/despachos" className="volver">← Despachos</Link>
        <h1>Guía <span className="mono">{despacho.guia}</span></h1>

        <section className="tarjeta">
          <dl className="ficha">
            <div className="dato"><dt>Destino</dt><dd>{despacho.sede?.nombre} ({despacho.regional.abreviacion})</dd></div>
            <div className="dato"><dt>Fecha de despacho</dt><dd>{fecha(despacho.fechaDespacho)}</dd></div>
            <div className="dato"><dt>Origen</dt><dd>{ORIGENES[despacho.origen]}</dd></div>
            <div className="dato"><dt>Registrado por</dt><dd>{despacho.creadoPor.nombre}</dd></div>
            <div className="dato">
              <dt>Avance</dt>
              <dd>{despacho.conteo.recibido} recibido(s), {despacho.conteo.pendiente} pendiente(s)
                {despacho.conteo.danado + despacho.conteo.faltante > 0 && `, ${despacho.conteo.danado + despacho.conteo.faltante} con novedad`}
              </dd>
            </div>
          </dl>
        </section>

        <section className="tarjeta">
          <h2>Equipos</h2>
          <ul className="items">
            {despacho.items.map((i) => (
              <li key={i.id}>
                <div className="item-cabeza">
                  <div>
                    <strong className="mono">{i.serial}</strong>
                    {i.imei && <span className="mono suave imei-item">IMEI {i.imei}</span>}
                    <div className="suave">{i.modelo.tipo.nombre} · {i.modelo.modelo}</div>
                  </div>
                  <span className={`estado recepcion-${i.estado}`}>{RECEPCION[i.estado]}</span>
                </div>
                {i.estado !== "pendiente" && (
                  <p className="suave">
                    {fecha(i.fechaRecepcion)} · {i.recibidoPor?.nombre}
                    {i.observaciones && ` · ${i.observaciones}`}
                    {i.activoId && <> · <Link to={`/activos/${i.activoId}`}>Ver activo</Link></>}
                  </p>
                )}
                {i.estado === "pendiente" && puedeRecibir && (
                  abierto === i.id
                    ? <Recepcion item={i} minimo={minimo} alCancelar={() => setAbierto(null)} alTerminar={() => { setAbierto(null); cargar(); }} />
                    : <button className="secundario" onClick={() => setAbierto(i.id)}>Confirmar recepción</button>
                )}
              </li>
            ))}
          </ul>
        </section>
      </main>
    </>
  );
}