import { Fragment, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import Encabezado from "../components/Encabezado.jsx";
import Ayuda from "../components/Ayuda.jsx";
import BotonIcono from "../components/BotonIcono.jsx";
import { EstadoCelular, fecha } from "../lib/celulares.jsx";
import { AvanceLote } from "./LotesCelulares.jsx";

// 16 nov, 5:19 p. m. (sin el año, para que la tabla quepa)
const fechaCorta = (f) => (f ? new Date(f).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");

// Columnas de tu revisión (las verdes del Excel). Cada solicitud solo usa las que aplican a su tipo.
// Al pasar el mouse por el título sale qué se revisa.
const COLUMNAS = [
  { clave: "correo_da", texto: "Correo DA", ayuda: "El correo del usuario está activo en DA" },
  { clave: "solicitud", texto: "Solicitud", ayuda: "Solicitud TH (ingreso, reemplazo, encargo y cambio JD) o Solicitud de usuario (renovación y hurto/pérdida)" },
  { clave: "ok_dr", texto: "Aprobación", ayuda: "OK del Director Regional, Gerente Administrativo Regional o Nacional" },
  { clave: "foto", texto: "Evidencia", ayuda: "Evidencia visual (foto o video)" },
  { clave: "fiscalia", texto: "FUNC", ayuda: "Formato Único de Noticia Criminal, con serial o IMEI en el relato de los hechos" },
];

// Las que llegaron después del cierre (domingo 11:59 p. m.) van aparte: son del lote del lunes siguiente
const PESTANAS = [
  { clave: "enviada", texto: "Por revisar", filtro: (s) => s.estado === "enviada" && !s.despuesDelCierre },
  { clave: "aprobada", texto: "Aprobadas", filtro: (s) => s.estado === "aprobada" && !s.despuesDelCierre },
  { clave: "denegada", texto: "Denegadas esta semana", filtro: (s) => s.estado === "denegada" },
  { clave: "siguiente", texto: "Próximo lunes", filtro: (s) => s.despuesDelCierre && s.estado !== "denegada" },
];

export default function RevisionCelulares() {
  const navigate = useNavigate();
  const [datos, setDatos] = useState(null);
  const [lotes, setLotes] = useState([]);
  const [motivos, setMotivos] = useState([]);
  const [pestana, setPestana] = useState("enviada");
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [denegando, setDenegando] = useState(null); // { id, motivo, comentario }
  const [confirmarLote, setConfirmarLote] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  function cargar() {
    api("/celulares/revision").then(setDatos).catch((e) => setError(e.message));
    api("/celulares/lotes").then(setLotes).catch(() => {});
  }
  useEffect(() => {
    cargar();
    api("/celulares/catalogo").then((c) => setMotivos(c.motivos)).catch(() => {});
  }, []);

  // Cambia una solicitud en la lista con lo que responde el servidor
  const reemplazar = (s) => setDatos((d) => ({ ...d, solicitudes: d.solicitudes.map((x) => (x.id === s.id ? s : x)) }));

  async function accion(ruta, cuerpo) {
    setError("");
    setAviso("");
    setOcupado(true);
    try {
      const s = await api(ruta, { metodo: ruta.endsWith("/verificacion") ? "PUT" : "POST", datos: cuerpo });
      reemplazar(s);
      return s;
    } catch (e) {
      setError(e.message);
      return null;
    } finally {
      setOcupado(false);
    }
  }

  const marcar = (s, clave) => accion(`/celulares/${s.id}/verificacion`, { clave, valor: !s.verificacion?.[clave] });
  const aprobar = (s) => accion(`/celulares/${s.id}/aprobar`);
  const reabrir = (s) => accion(`/celulares/${s.id}/reabrir`);
  async function denegar() {
    const s = await accion(`/celulares/${denegando.id}/denegar`, { motivo: denegando.motivo, comentario: denegando.comentario });
    if (s) {
      setDenegando(null);
      setAviso(`Solicitud de ${s.usuarioCorreo} denegada. Le llegó el aviso a ${s.creadoPor?.nombre}.`);
    }
  }

  async function armarLote() {
    setError("");
    setOcupado(true);
    try {
      const l = await api("/celulares/lotes", { metodo: "POST" });
      setConfirmarLote(false);
      setAviso(`${l.nombre} enviada a Colaboración TI con ${l.total} celular${l.total === 1 ? "" : "es"}.`);
      cargar();
    } catch (e) {
      setError(e.message);
    } finally {
      setOcupado(false);
    }
  }

  if (!datos) return (<><Encabezado /><main className="contenido"><p className="suave">{error || "Cargando…"}</p></main></>);

  const filtroDe = (clave) => PESTANAS.find((p) => p.clave === clave).filtro;
  const lista = datos.solicitudes.filter(filtroDe(pestana));
  // En "Por revisar" y "Aprobadas" el estado ya lo dice la pestaña: la columna solo sale en las otras
  const conEstado = ["denegada", "siguiente"].includes(pestana);
  const cuenta = (clave) => datos.solicitudes.filter(filtroDe(clave)).length;
  const aprobadas = cuenta("aprobada"); // solo las de este lunes entran al lote
  const cargosNuevos = datos.solicitudes.filter((s) => s.estado === "enviada" && s.cargoPorCrear).length;
  // Solo se muestran las columnas de revisión que usa alguna solicitud de la vista
  const columnas = COLUMNAS.filter((c) => lista.some((s) => s.verificacionesLista.some((v) => v.clave === c.clave)));

  return (
    <>
      <Encabezado />
      <main className="contenido extra-ancho revision-celulares">
        <Link to="/celulares" className="volver">← Solicitudes de celulares</Link>
        <div className="titulo-pagina">
          <h1>
            Revisión de celulares
            <Ayuda texto="Marca lo que verificaste en el ticket y aprueba o deniega. Con las aprobadas armas el lote para Colaboración TI." />
          </h1>
          <div className="lote-accion">
            {confirmarLote ? (
              <>
                <span>¿Enviar <b>{datos.nombreLote}</b> con {aprobadas} celular{aprobadas === 1 ? "" : "es"}?</span>
                <button type="button" className="pequeno" onClick={armarLote} disabled={ocupado}>Enviar a Colaboración TI</button>
                <button type="button" className="secundario pequeno" onClick={() => setConfirmarLote(false)}>Cancelar</button>
              </>
            ) : (
              <button type="button" className="pequeno" onClick={() => setConfirmarLote(true)} disabled={!aprobadas}
                title={aprobadas ? "" : "Aún no hay solicitudes aprobadas"}>
                Armar lote ({aprobadas})
              </button>
            )}
          </div>
        </div>

        {aviso && <p className="aviso-ok">{aviso}</p>}
        {cargosNuevos > 0 && (
          <p className="aviso-cargos">
            {cargosNuevos === 1 ? "1 solicitud trae un cargo nuevo" : `${cargosNuevos} solicitudes traen un cargo nuevo`}. Créalo en{" "}
            <Link to="/cargos">Cargos y gamas</Link> para poder aprobar.
          </p>
        )}
        {error && <p className="error">{error}</p>}

        <div className="pestanas">
          {PESTANAS.map((p) => (
            <button key={p.clave} type="button" className={`enlace pestana${pestana === p.clave ? " activa" : ""}`} onClick={() => setPestana(p.clave)}>
              {p.texto} <span className="cuenta">{cuenta(p.clave)}</span>
            </button>
          ))}
        </div>

        {pestana === "siguiente" && lista.length > 0 && (
          <p className="nota-siguiente">Llegaron después del cierre del domingo. Puedes irlas revisando; entran al lote del próximo lunes.</p>
        )}
        <section className="tarjeta tabla-contenedor">
          {lista.length === 0 ? (
            <p className="nota suave">
              {{
                enviada: "No hay solicitudes por revisar.",
                aprobada: "No hay aprobadas pendientes de lote.",
                denegada: "No hay denegadas esta semana.",
                siguiente: "Aún no hay solicitudes para el próximo lunes.",
              }[pestana]}
            </p>
          ) : (
            <table className="tabla una-linea">
              <thead>
                <tr>
                  <th>Usuario</th><th>Tipo</th><th>Ticket</th><th>SIM</th>
                  {columnas.map((c) => <th key={c.clave} className="col-check" title={c.ayuda}>{c.texto}</th>)}
                  <th>Enviada</th>{conEstado && <th>Estado</th>}<th></th>
                </tr>
              </thead>
              <tbody>
                {lista.map((s) => {
                  const aplica = Object.fromEntries(s.verificacionesLista.map((v) => [v.clave, v.texto]));
                  const completa = s.verificacionesLista.every((v) => s.verificacion?.[v.clave]);
                  return (
                    <Fragment key={s.id}>
                      <tr>
                        <td>
                          <Link to={`/celulares/${s.id}`} className="enlace-usuario">{s.usuarioCorreo}</Link>
                          <span className="suave bloque">
                            {s.regional?.abreviacion} · {s.esCelularArea ? `Área ${s.areaNombre}` : s.cargo}
                            {s.cargoPorCrear && <Link to="/cargos" className="cargo-nuevo" title={`Cargo nuevo: ${s.cargo}. Créalo para poder aprobar.`}>Cargo nuevo</Link>}
                          </span>
                        </td>
                        <td>{s.tipoTexto}{s.deuda && <span className="suave bloque">Deuda</span>}</td>
                        <td className="mono">{s.ticket}</td>
                        <td>{s.activaSim ? s.activacionTexto : <span className="vacio-celda">—</span>}</td>
                        {columnas.map((c) => (
                          <td key={c.clave} className="col-check">
                            {aplica[c.clave] ? (
                              <label className="check-revision" title={aplica[c.clave]}>
                                <input type="checkbox" aria-label={aplica[c.clave]} checked={!!s.verificacion?.[c.clave]}
                                  disabled={s.estado !== "enviada" || ocupado} onChange={() => marcar(s, c.clave)} />
                                {c.clave === "solicitud" && <span className="suave tipo-solicitud">{aplica[c.clave] === "Solicitud TH" ? "TH" : "Usuario"}</span>}
                              </label>
                            ) : <span className="vacio-celda">—</span>}
                          </td>
                        ))}
                        <td className="suave">
                          {fechaCorta(s.fechaEnvio)}
                        </td>
                        {conEstado && (
                          <td>
                            <EstadoCelular estado={s.estado} />
                            {s.estado === "denegada" && <span className="suave bloque">{s.motivoDenegacion}</span>}
                            {s.estado === "denegada" && s.loteId && <span className="suave bloque">Rechazada por Colaboración TI</span>}
                          </td>
                        )}
                        <td>
                          <div className="acciones-fila">
                            {s.estado === "enviada" && (
                              <>
                                <BotonIcono icono="aprobar"
                                  texto={s.cargoPorCrear ? "Aprobar: primero crea el cargo en Cargos y gamas" : completa ? "Aprobar" : "Aprobar: marca primero las revisiones"}
                                  disabled={!completa || s.cargoPorCrear || ocupado} onClick={() => aprobar(s)} />
                                <BotonIcono icono="denegar" texto="Denegar" peligro
                                  onClick={() => setDenegando({ id: s.id, motivo: "", comentario: "" })} />
                              </>
                            )}
                            {["aprobada", "denegada"].includes(s.estado) && !s.loteId && (
                              <BotonIcono icono="reactivar" texto="Deshacer: volver a por revisar" onClick={() => reabrir(s)} />
                            )}
                          </div>
                        </td>
                      </tr>
                      {denegando?.id === s.id && (
                        <tr className="fila-denegar">
                          <td colSpan={(conEstado ? 7 : 6) + columnas.length}>
                            <div className="denegar">
                              <label>Motivo
                                <select value={denegando.motivo} onChange={(e) => setDenegando({ ...denegando, motivo: e.target.value })}>
                                  <option value="">Elige el motivo</option>
                                  {motivos.map((m) => <option key={m} value={m}>{m}</option>)}
                                </select>
                              </label>
                              <label className="comentario">Comentario {denegando.motivo !== "Otro" && <span className="suave">(opcional)</span>}
                                <input maxLength={300} value={denegando.comentario}
                                  onChange={(e) => setDenegando({ ...denegando, comentario: e.target.value })} />
                              </label>
                              <button type="button" className="pequeno boton-peligro" onClick={denegar}
                                disabled={ocupado || !denegando.motivo || (denegando.motivo === "Otro" && !denegando.comentario.trim())}>
                                Denegar
                              </button>
                              <button type="button" className="secundario pequeno" onClick={() => setDenegando(null)}>Cancelar</button>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>

        {lotes.length > 0 && (
          <section className="tarjeta tabla-contenedor lotes-enviados">
            <h2>Lotes enviados</h2>
            <table className="tabla una-linea">
              <thead><tr><th>Lote</th><th>Fecha</th><th>Celulares</th><th>Despacho</th><th>Armó</th></tr></thead>
              <tbody>
                {lotes.map((l) => (
                  <tr key={l.id} className="clic" onClick={() => navigate(`/celulares/lotes/${l.id}`)}>
                    <td><Link to={`/celulares/lotes/${l.id}`} className="enlace-usuario" onClick={(e) => e.stopPropagation()}>{l.nombre}</Link></td>
                    <td>{fecha(l.creadoEn)}</td>
                    <td>{l.total}</td>
                    <td><AvanceLote hechos={l.despachadas} total={l.total} /></td>
                    <td>{l.creadoPor?.nombre}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </main>
    </>
  );
}