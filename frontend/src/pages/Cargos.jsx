import { Fragment, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import Encabezado from "../components/Encabezado.jsx";
import Ayuda from "../components/Ayuda.jsx";
import BotonIcono from "../components/BotonIcono.jsx";

const VACIO = { id: null, nombre: "", area: "", gama: "", desde: null };

// Cargos de la compañía para la solicitud de celulares: área y gama del celular.
// Los cargos nuevos que escriben los regionales llegan a "Por crear".
export default function Cargos() {
  const [datos, setDatos] = useState(null);
  const [form, setForm] = useState(VACIO);
  const [asignando, setAsignando] = useState(null); // { desde, cargoId }
  const [buscar, setBuscar] = useState("");
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const cargar = () => api("/celulares/cargos").then(setDatos).catch((e) => setError(e.message));
  useEffect(() => { cargar(); }, []);

  async function enviar(ruta, metodo, cuerpo, mensaje) {
    setOcupado(true);
    setError("");
    setAviso("");
    try {
      await api(ruta, { metodo, datos: cuerpo });
      setAviso(mensaje);
      setForm(VACIO);
      setAsignando(null);
      await cargar();
    } catch (e) {
      setError(e.message);
    } finally {
      setOcupado(false);
    }
  }

  function guardar(e) {
    e.preventDefault();
    const cuerpo = { nombre: form.nombre, area: form.area, gama: form.gama || null, desde: form.desde };
    if (form.id) enviar(`/celulares/cargos/${form.id}`, "PUT", cuerpo, `Guardé los cambios de ${form.nombre.trim()}.`);
    else enviar("/celulares/cargos", "POST", cuerpo, `Agregué ${form.nombre.trim()}${form.desde ? " y sus solicitudes ya se pueden aprobar" : ""}.`);
  }
  const asignar = () => {
    const cargo = datos.cargos.find((c) => c.id === Number(asignando.cargoId));
    enviar("/celulares/cargos/asignar", "POST", { desde: asignando.desde, cargoId: cargo.id }, `Las solicitudes de "${asignando.desde}" quedaron con ${cargo.nombre}.`);
  };
  const borrar = (c) => enviar(`/celulares/cargos/${c.id}`, "DELETE", undefined, `Borré ${c.nombre}.`);
  const cambiar = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e.target.value }));

  if (!datos) return (<><Encabezado /><main className="contenido"><p className="suave">{error || "Cargando…"}</p></main></>);

  const areas = [...new Set(datos.cargos.map((c) => c.area))];
  const texto = buscar.trim().toLowerCase();
  const visibles = datos.cargos.filter((c) => !texto || `${c.nombre} ${c.area}`.toLowerCase().includes(texto));
  const grupos = areas.map((a) => [a, visibles.filter((c) => c.area === a)]).filter(([, cs]) => cs.length);

  return (
    <>
      <Encabezado />
      <main className="contenido cargos-gamas">
        <Link to="/" className="volver">← Inicio</Link>
        <div className="titulo-pagina">
          <h1>
            Cargos y gamas
            <Ayuda texto="Los regionales eligen el cargo de esta lista al pedir un celular, y la gama dice qué modelos le corresponden. Si un cargo no está, el regional lo escribe y te llega aquí en Por crear." />
          </h1>
        </div>

        {aviso && <p className="aviso-ok">{aviso}</p>}
        {error && <p className="error">{error}</p>}

        {datos.porCrear.length > 0 && (
          <section className="tarjeta tabla-contenedor por-crear">
            <h2>Por crear</h2>
            <p className="suave">Cargos que escribieron los regionales. Sus solicitudes se aprueban cuando el cargo está en la lista.</p>
            <table className="tabla">
              <thead>
                <tr><th>Cargo escrito</th><th>Solicitudes</th><th>Gama sugerida</th><th /></tr>
              </thead>
              <tbody>
                {datos.porCrear.map((p) => (
                  <Fragment key={p.texto}>
                    <tr>
                      <td>{p.texto}<span className="suave bloque">{p.regionales.join(", ")}</span></td>
                      <td>{p.solicitudes}</td>
                      <td>{datos.gamas[p.sugerida]}</td>
                      <td className="celda-acciones">
                        <div className="acciones-fila">
                          <button type="button" className="pequeno"
                            onClick={() => { setAsignando(null); setForm({ ...VACIO, nombre: p.texto, gama: p.sugerida, desde: p.texto }); }}>
                            Crear
                          </button>
                          <button type="button" className="secundario pequeno" onClick={() => setAsignando({ desde: p.texto, cargoId: "" })}>
                            Ya está en la lista
                          </button>
                        </div>
                      </td>
                    </tr>
                    {asignando?.desde === p.texto && (
                      <tr className="fila-asignar">
                        <td colSpan={4}>
                          <div className="asignar-cargo">
                            <label>Es el mismo cargo que
                              <select value={asignando.cargoId} onChange={(e) => setAsignando({ ...asignando, cargoId: e.target.value })}>
                                <option value="">Elige el cargo</option>
                                {areas.map((a) => (
                                  <optgroup key={a} label={a}>
                                    {datos.cargos.filter((c) => c.area === a).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                                  </optgroup>
                                ))}
                              </select>
                            </label>
                            <button type="button" className="pequeno" disabled={!asignando.cargoId || ocupado} onClick={asignar}>Asignar</button>
                            <button type="button" className="secundario pequeno" onClick={() => setAsignando(null)}>Cancelar</button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </section>
        )}

        <form className="tarjeta formulario form-cargo" onSubmit={guardar}>
          <h2>{form.id ? `Editar ${datos.cargos.find((c) => c.id === form.id)?.nombre}` : form.desde ? "Crear el cargo nuevo" : "Agregar cargo"}</h2>
          <div className="fila">
            <label>Cargo
              <input value={form.nombre} onChange={cambiar("nombre")} maxLength={80} required placeholder="Ej.: Analista de seguridad" />
            </label>
            <label>Área
              <input value={form.area} onChange={cambiar("area")} maxLength={60} required list="areas-cargo" placeholder="Elige o escribe una nueva" />
              <datalist id="areas-cargo">{areas.map((a) => <option key={a} value={a} />)}</datalist>
            </label>
            <label>Gama del celular
              <select value={form.gama} onChange={cambiar("gama")}>
                <option value="">Según la matriz de gamas</option>
                {Object.entries(datos.gamas).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
          </div>
          <div className="acciones-fila">
            <button type="submit" className="pequeno" disabled={ocupado}>{form.id ? "Guardar cambios" : form.desde ? "Crear" : "Agregar"}</button>
            {(form.id || form.desde || form.nombre) && (
              <button type="button" className="secundario pequeno" onClick={() => setForm(VACIO)}>Cancelar</button>
            )}
          </div>
        </form>

        <div className="barra-cargos">
          <p className="cuenta-filas">{datos.cargos.length} cargos en {areas.length} áreas</p>
          <input type="search" className="buscar-cargo" placeholder="Buscar cargo o área" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
        </div>
        <section className="tarjeta tabla-contenedor">
          {grupos.length === 0 ? (
            <p className="nota suave">{texto ? "Ningún cargo coincide con la búsqueda." : "Aún no hay cargos."}</p>
          ) : (
            <table className="tabla tabla-cargos">
              <thead>
                <tr><th>Cargo</th><th>Gama</th><th>Solicitudes</th><th /></tr>
              </thead>
              <tbody>
                {grupos.map(([area, cargos]) => (
                  <Fragment key={area}>
                    <tr className="grupo-area"><td colSpan={4}>{area} <span className="suave">· {cargos.length}</span></td></tr>
                    {cargos.map((c) => (
                      <tr key={c.id} className={form.id === c.id ? "editando" : ""}>
                        <td>{c.nombre}</td>
                        <td><span className={`gama gama-${c.gama}`}>{datos.gamas[c.gama]}</span></td>
                        <td>{c.solicitudes || <span className="vacio-celda">—</span>}</td>
                        <td className="celda-acciones">
                          <div className="acciones-fila">
                            <BotonIcono icono="editar" texto="Editar"
                              onClick={() => { setAsignando(null); setForm({ id: c.id, nombre: c.nombre, area: c.area, gama: c.gama, desde: null }); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
                            {c.solicitudes === 0 && <BotonIcono icono="eliminar" texto="Borrar" peligro disabled={ocupado} onClick={() => borrar(c)} />}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </main>
    </>
  );
}