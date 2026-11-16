import { Fragment, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api.js";
import Encabezado from "../components/Encabezado.jsx";
import Ayuda from "../components/Ayuda.jsx";
import { useSesion } from "../sesion.jsx";
import { descargarExcel } from "../lib/excel.js";
import { EstadoCelular, fecha } from "../lib/celulares.jsx";
import { fecha as fechaDia, hoy } from "../formato.js";
import { AvanceLote } from "./LotesCelulares.jsx";

const PESTANAS = [
  { clave: "pendientes", texto: "Por despachar", filtro: (s) => s.estado === "en_lote" },
  { clave: "despachadas", texto: "Despachados", filtro: (s) => s.estado === "despachada" },
  { clave: "rechazadas", texto: "Rechazados", filtro: (s) => s.estado === "denegada" },
  { clave: "todas", texto: "Todos", filtro: () => true },
];

// Cómo va el celular en Despachos
const LLEGADA = { pendiente: "En camino", recibido: "Recibido en la regional", danado: "Llegó con daños", faltante: "No llegó" };

const listo = (s) => s.estado === "en_lote" && s.revisadaTi && s.alistado;
const datosCelular = (s) => ({
  modelo: s.modeloNuevo ?? "", serial: s.serialNuevo ?? "", imei: s.imeiNuevo ?? "",
  finGarantia: s.finGarantiaNuevo ? s.finGarantiaNuevo.slice(0, 10) : "",
});

// Un lote para Colaboración TI: la lista resumida por regional y, al abrir una solicitud,
// un panel para revisar sus soportes y alistar el celular. Cada regional sale con una sola guía.
// La gestora lo ve igual, sin poder cambiarlo.
export default function LoteCelulares() {
  const { id } = useParams();
  const { usuario } = useSesion();
  const [lote, setLote] = useState(null);
  const [motivos, setMotivos] = useState([]);
  const [error, setError] = useState("");
  const [pestana, setPestana] = useState("pendientes");
  const [abiertaId, setAbiertaId] = useState(null);
  const [guias, setGuias] = useState({}); // guía de cada regional
  const [ocupado, setOcupado] = useState(false);

  const esColaboracion = usuario.rol === "colaboracion_ti";

  function cargar() {
    return api(`/celulares/lotes/${id}`).then(setLote).catch((e) => setError(e.message));
  }
  useEffect(() => {
    cargar();
    api("/celulares/catalogo").then((c) => setMotivos(c.motivos)).catch(() => {});
  }, [id]);

  const reemplazar = (nueva) => setLote((l) => ({ ...l, solicitudes: l.solicitudes.map((x) => (x.id === nueva.id ? nueva : x)) }));

  async function despachar(e, regionalId) {
    e.preventDefault();
    setOcupado(true);
    setError("");
    try {
      await api(`/celulares/lotes/${id}/despachar`, { metodo: "POST", datos: { regionalId, guia: guias[regionalId] ?? "" } });
      setGuias((g) => ({ ...g, [regionalId]: "" }));
      await cargar();
    } catch (err) {
      setError(err.message);
    } finally {
      setOcupado(false);
    }
  }

  function exportar() {
    descargarExcel(`${lote.nombre}.xlsx`, [{
      nombre: "Celulares",
      columnas: [
        { titulo: "Regional", ancho: 10, valor: (s) => s.regional?.abreviacion },
        { titulo: "Usuario", ancho: 32, valor: (s) => s.usuarioCorreo },
        { titulo: "Celular de área", ancho: 18, valor: (s) => (s.esCelularArea ? s.areaNombre : "") },
        { titulo: "Cargo", ancho: 26, valor: (s) => s.cargo },
        { titulo: "Gama", ancho: 12, valor: (s) => s.gamaTexto },
        { titulo: "Tipo", ancho: 22, valor: (s) => s.tipoTexto },
        { titulo: "Ticket", ancho: 14, valor: (s) => s.ticket },
        { titulo: "Activación SIM", ancho: 14, valor: (s) => (s.activaSim ? s.activacionTexto : "No") },
        { titulo: "Cédula", ancho: 14, valor: (s) => s.cedula },
        { titulo: "ICCID", ancho: 24, valor: (s) => s.iccid },
        { titulo: "Modelo anterior", ancho: 18, valor: (s) => s.modeloAnterior },
        { titulo: "Serial anterior", ancho: 18, valor: (s) => s.serialAnterior },
        { titulo: "IMEI anterior", ancho: 18, valor: (s) => s.imeiAnterior },
        { titulo: "Diagnóstico", ancho: 24, valor: (s) => s.diagnostico },
        { titulo: "Modelo nuevo", ancho: 18, valor: (s) => s.modeloNuevo },
        { titulo: "Serial nuevo", ancho: 18, valor: (s) => s.serialNuevo },
        { titulo: "IMEI nuevo", ancho: 18, valor: (s) => s.imeiNuevo },
        { titulo: "Fin de garantía", ancho: 14, valor: (s) => (s.finGarantiaNuevo ? fechaDia(s.finGarantiaNuevo) : "") },
        { titulo: "Estado", ancho: 16, valor: (s) => ({ en_lote: "Por despachar", despachada: "Despachado", denegada: "Rechazado" })[s.estado] },
        { titulo: "Guía", ancho: 16, valor: (s) => s.guiaDespacho },
      ],
      filas: lote.solicitudes,
    }]);
  }

  if (!lote) {
    return (
      <>
        <Encabezado />
        <main className="contenido">
          <Link to="/celulares/lotes" className="volver">← Lotes de celulares</Link>
          <p className={error ? "error" : "nota suave"}>{error || "Cargando…"}</p>
        </main>
      </>
    );
  }

  const vigentes = lote.solicitudes.filter((s) => s.estado !== "denegada");
  const despachadas = vigentes.filter((s) => s.estado === "despachada").length;
  const actual = PESTANAS.find((p) => p.clave === pestana);
  const visibles = lote.solicitudes.filter(actual.filtro);
  // Agrupadas por regional: cada regional sale con una guía
  const grupos = [];
  for (const s of visibles) {
    const g = grupos.find((x) => x.regional.id === s.regional?.id);
    if (g) g.solicitudes.push(s);
    else grupos.push({ regional: s.regional, solicitudes: [s] });
  }
  const abierta = lote.solicitudes.find((s) => s.id === abiertaId);
  // La siguiente por despachar, en el orden de la lista, para seguir sin cerrar el panel
  const siguiente = abierta && visibles.slice(visibles.indexOf(abierta) + 1).find((s) => s.estado === "en_lote" && !listo(s));

  return (
    <>
      <Encabezado />
      <main className={`contenido extra-ancho lote-celulares${abierta ? " con-panel" : ""}`}>
        <Link to={esColaboracion ? "/celulares/lotes" : "/celulares/revision"} className="volver">
          {esColaboracion ? "← Lotes de celulares" : "← Revisión de celulares"}
        </Link>
        <div className="titulo-pagina">
          <h1>
            {lote.nombre}
            <Ayuda texto="Abre cada solicitud para revisar sus soportes y alistar el celular con su modelo, serial, IMEI y fin de garantía. Cada regional sale con una sola guía: al despachar, sus celulares quedan en Despachos y se vuelven activos cuando la regional los recibe." />
          </h1>
          <button type="button" className="secundario pequeno" onClick={exportar}>Exportar a Excel</button>
        </div>
        <p className="resumen-lote">
          Armado por {lote.creadoPor?.nombre} el {fecha(lote.creadoEn)}
          <AvanceLote hechos={despachadas} total={vigentes.length} />
        </p>

        {error && <p className="error">{error}</p>}

        <div className="barra-filtros">
          <div className="pestanas">
            {PESTANAS.map((p) => {
              const n = lote.solicitudes.filter(p.filtro).length;
              if (p.clave === "rechazadas" && n === 0) return null;
              return (
                <button key={p.clave} type="button" className={`enlace pestana${pestana === p.clave ? " activa" : ""}${p.clave === "rechazadas" ? " con-error" : ""}`}
                  onClick={() => { setPestana(p.clave); setAbiertaId(null); }}>
                  {p.texto} <span className="cuenta">{n}</span>
                </button>
              );
            })}
          </div>
        </div>

        <section className="tarjeta tabla-contenedor">
          {visibles.length === 0 ? (
            <p className="nota suave">{pestana === "pendientes" ? "Ya despachaste todos los celulares de este lote." : "No hay celulares en esta vista."}</p>
          ) : (
            <table className="tabla">
              <thead>
                <tr><th>Usuario</th><th>Tipo</th><th>Ticket</th><th>Enviada</th><th>Estado</th></tr>
              </thead>
              <tbody>
                {grupos.map((g) => {
                  const porDespachar = g.solicitudes.filter((s) => s.estado === "en_lote");
                  const listos = porDespachar.filter(listo).length;
                  const guia = guias[g.regional.id] ?? "";
                  return (
                    <Fragment key={g.regional.id}>
                      <tr className="grupo-regional">
                        <td colSpan={5}>
                          <div className="grupo-cabeza">
                            <span><b>{g.regional.abreviacion}</b> {g.regional.nombre}</span>
                            {porDespachar.length > 0 && (
                              <span className="suave">{listos} de {porDespachar.length} listo{porDespachar.length === 1 ? "" : "s"}</span>
                            )}
                            {esColaboracion && porDespachar.length > 0 && (
                              <form className="despachar-regional" onSubmit={(e) => despachar(e, g.regional.id)}>
                                <input placeholder="Guía" aria-label={`Guía para ${g.regional.abreviacion}`} maxLength={40}
                                  value={guia} onChange={(e) => setGuias((x) => ({ ...x, [g.regional.id]: e.target.value }))} />
                                <button type="submit" className="pequeno" disabled={ocupado || !listos || !guia.trim()}>
                                  Despachar{listos > 0 ? ` ${listos}` : ""}
                                </button>
                              </form>
                            )}
                          </div>
                        </td>
                      </tr>
                      {g.solicitudes.map((s) => (
                        <tr key={s.id} className={`clic${s.id === abiertaId ? " seleccionada" : ""}`} onClick={() => setAbiertaId(s.id)}>
                          <td>
                            {s.usuarioCorreo}
                            <span className="suave bloque">{s.esCelularArea ? `Celular del área ${s.areaNombre}` : s.cargo}</span>
                          </td>
                          <td>{s.tipoTexto}</td>
                          <td className="mono">{s.ticket}</td>
                          <td className="suave">{fecha(s.fechaEnvio)}</td>
                          <td><EstadoLote s={s} /></td>
                        </tr>
                      ))}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
      </main>

      {abierta && (
        <PanelSolicitud
          key={abierta.id} s={abierta} editable={esColaboracion} motivos={motivos} modelos={lote.modelos ?? []} gamas={lote.gamas ?? {}}
          onCambio={reemplazar} onCerrar={() => setAbiertaId(null)}
          onSiguiente={siguiente ? () => setAbiertaId(siguiente.id) : null}
        />
      )}
    </>
  );
}

// Estado corto de la fila
function EstadoLote({ s }) {
  if (s.estado === "despachada") {
    return (
      <>
        <EstadoCelular estado="despachada" />
        <span className="suave bloque">Guía <span className="mono">{s.guiaDespacho}</span></span>
      </>
    );
  }
  if (s.estado === "denegada") return <span className="estado estado-cel-denegada">Rechazada</span>;
  if (listo(s)) return <span className="paso-lote listo">Listo para despachar</span>;
  return <span className="paso-lote">{!s.revisadaTi ? "Falta revisar soportes" : "Falta alistar"}</span>;
}

// Panel de una solicitud: sus datos, los soportes y el celular nuevo
function PanelSolicitud({ s, editable, motivos, modelos, gamas, onCambio, onCerrar, onSiguiente }) {
  // Los modelos de la gama del cargo. Si solo hay uno, ya queda elegido.
  const deLaGama = s.gama ? modelos.filter((m) => m.gama === s.gama) : modelos;
  const [form, setForm] = useState(() => {
    const d = datosCelular(s);
    if (!d.modelo && deLaGama.length === 1) d.modelo = deLaGama[0].modelo;
    return d;
  });
  const [rechazo, setRechazo] = useState(null); // { motivo, comentario }
  const [error, setError] = useState("");
  const [guardado, setGuardado] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  // Esc cierra el panel
  useEffect(() => {
    const tecla = (e) => e.key === "Escape" && onCerrar();
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [onCerrar]);

  const item = s.despachoItem;
  const porDespachar = s.estado === "en_lote";
  const puedeAlistar = editable && (porDespachar || (s.estado === "despachada" && item?.estado === "pendiente"));

  async function enviar(ruta, metodo, datos) {
    setOcupado(true);
    setError("");
    setGuardado(false);
    try {
      const nueva = await api(ruta, { metodo, datos });
      onCambio(nueva);
      return nueva;
    } catch (e) {
      setError(e.message);
      return null;
    } finally {
      setOcupado(false);
    }
  }

  const marcar = (clave) => enviar(`/celulares/${s.id}/verificacion-ti`, "PUT", { clave, valor: !s.verificacionTi?.[clave] });
  async function alistar(e) {
    e.preventDefault();
    if (await enviar(`/celulares/${s.id}/alistar`, "PUT", form)) setGuardado(true);
  }
  const rechazar = () => enviar(`/celulares/${s.id}/rechazar`, "POST", rechazo).then((n) => n && setRechazo(null));
  const cambiar = (campo) => (e) => { setGuardado(false); setForm((f) => ({ ...f, [campo]: e.target.value })); };

  return (
    <>
      <div className="panel-fondo" onClick={onCerrar} aria-hidden="true" />
      <aside className="panel-solicitud" aria-label={`Solicitud de ${s.usuarioCorreo}`}>
        <header className="panel-cabeza">
          <div>
            <h2>{s.usuarioCorreo}</h2>
            <p className="suave">{s.esCelularArea ? `Celular del área ${s.areaNombre}` : s.cargo} · {s.regional?.abreviacion}</p>
          </div>
          <button type="button" className="cerrar-panel" aria-label="Cerrar" onClick={onCerrar}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </header>

        <div className="panel-cuerpo">
          {s.estado === "denegada" && (
            <p className="aviso-denegada">Rechazada: {s.motivoDenegacion}{s.comentarioDenegacion ? `. ${s.comentarioDenegacion}` : ""}</p>
          )}

          <section>
            <h3>Solicitud</h3>
            <dl className="datos-panel">
              <dt>Tipo</dt><dd>{s.tipoTexto}{s.deuda ? " · Deuda" : ""}</dd>
              <dt>Gama</dt><dd>{s.gamaTexto ?? "Sin gama: el cargo no está en la lista"}</dd>
              <dt>Ticket</dt><dd className="mono">{s.ticket}</dd>
              <dt>Enviada</dt><dd>{fecha(s.fechaEnvio)} por {s.creadoPor?.nombre}</dd>
              <dt>SIM</dt>
              <dd>
                {s.activaSim ? (
                  <>{s.activacionTexto} · C.C. <span className="mono">{s.cedula}</span><span className="bloque">ICCID <span className="mono">{s.iccid}</span></span></>
                ) : "No"}
              </dd>
              {s.modeloAnterior && (
                <>
                  <dt>Equipo anterior</dt>
                  <dd>
                    {s.modeloAnterior} · Serial <span className="mono">{s.serialAnterior}</span>
                    <span className="bloque">IMEI <span className="mono">{s.imeiAnterior}</span></span>
                    {s.diagnostico && <span className="bloque suave">{s.diagnostico}</span>}
                    {s.anteriorConservaEquipo && <span className="nota-conserva">Se quedó con el usuario anterior</span>}
                  </dd>
                </>
              )}
              {s.observaciones && (<><dt>Observaciones</dt><dd>{s.observaciones}</dd></>)}
            </dl>
            <Link to={`/celulares/${s.id}`} className="enlace-despacho">Ver la solicitud completa</Link>
          </section>

          <section>
            <h3>Soportes del ticket</h3>
            <div className="checks-panel">
              {s.verificacionesLista.map((v) => (
                <label key={v.clave} className="check-revision">
                  <input type="checkbox" checked={!!s.verificacionTi?.[v.clave]}
                    disabled={!editable || !porDespachar || ocupado} onChange={() => marcar(v.clave)} />
                  {v.texto}
                </label>
              ))}
            </div>
          </section>

          <section>
            <h3>Celular nuevo</h3>
            {puedeAlistar ? (
              <form className="form-celular" onSubmit={alistar}>
                <label>Modelo
                  <select value={form.modelo} onChange={cambiar("modelo")} required>
                    <option value="">{deLaGama.length ? "Elige el modelo" : "No hay modelos de esta gama"}</option>
                    {deLaGama.map((m) => (
                      <option key={m.modelo} value={m.modelo}>{m.modelo}{s.gama ? "" : ` (${gamas[m.gama]})`}</option>
                    ))}
                  </select>
                </label>
                <label>Serial<input value={form.serial} onChange={cambiar("serial")} maxLength={40} required /></label>
                <label>IMEI
                  <input value={form.imei} onChange={cambiar("imei")} inputMode="numeric" pattern="\d{15}" title="15 dígitos" maxLength={15} required />
                </label>
                <label>Fin de garantía<input type="date" value={form.finGarantia} onChange={cambiar("finGarantia")} min={hoy()} required /></label>
                <div className="acciones-fila">
                  <button type="submit" className="pequeno" disabled={ocupado}>{s.alistado ? "Guardar cambios" : "Guardar"}</button>
                  {guardado && <span className="guardado">Guardado</span>}
                </div>
              </form>
            ) : s.alistado ? (
              <dl className="datos-panel">
                <dt>Modelo</dt><dd>{s.modeloNuevo}</dd>
                <dt>Serial</dt><dd className="mono">{s.serialNuevo}</dd>
                <dt>IMEI</dt><dd className="mono">{s.imeiNuevo}</dd>
                <dt>Garantía</dt><dd>Hasta {fechaDia(s.finGarantiaNuevo)}</dd>
              </dl>
            ) : (
              <p className="suave">Sin alistar.</p>
            )}
            {s.estado === "despachada" && (
              <p className="despacho-panel">
                Guía <span className="mono">{s.guiaDespacho}</span> · {fecha(s.despachadaEn)}
                {item && <> · <span className={`llegada-${item.estado}`}>{LLEGADA[item.estado]}</span></>}
                {item && <Link to={`/despachos/${item.despachoId}`} className="enlace-despacho bloque">Ver en Despachos</Link>}
              </p>
            )}
          </section>

          {error && <p className="error">{error}</p>}

          {rechazo && (
            <section className="rechazo-panel">
              <label>Motivo
                <select value={rechazo.motivo} onChange={(e) => setRechazo({ ...rechazo, motivo: e.target.value })}>
                  <option value="">Elige el motivo</option>
                  {motivos.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </label>
              <label>Comentario {rechazo.motivo !== "Otro" && <span className="suave">(opcional)</span>}
                <input maxLength={300} value={rechazo.comentario} onChange={(e) => setRechazo({ ...rechazo, comentario: e.target.value })} />
              </label>
              <p className="suave">Le llega el aviso al regional y a la gestora. El regional la corrige y la envía de nuevo.</p>
              <div className="acciones-fila">
                <button type="button" className="pequeno boton-peligro" onClick={rechazar}
                  disabled={ocupado || !rechazo.motivo || (rechazo.motivo === "Otro" && !rechazo.comentario.trim())}>
                  Rechazar
                </button>
                <button type="button" className="secundario pequeno" onClick={() => setRechazo(null)}>Cancelar</button>
              </div>
            </section>
          )}
        </div>

        <footer className="panel-pie">
          {editable && porDespachar && !rechazo && (
            <button type="button" className="enlace peligro" onClick={() => setRechazo({ motivo: "", comentario: "" })}>Rechazar solicitud</button>
          )}
          {listo(s) && <span className="paso-lote listo">Listo para despachar</span>}
          {onSiguiente && <button type="button" className="secundario pequeno siguiente" onClick={onSiguiente}>Siguiente →</button>}
        </footer>
      </aside>
    </>
  );
}