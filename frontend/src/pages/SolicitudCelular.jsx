import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api.js";
import Encabezado from "../components/Encabezado.jsx";
import Ayuda from "../components/Ayuda.jsx";
import SoportesTommy from "../components/SoportesTommy.jsx";
import BotonIcono from "../components/BotonIcono.jsx";
import { EstadoCelular, PASOS, ESTADOS, fecha, fechaHora } from "../lib/celulares.jsx";

const VACIO = {
  regionalId: "", usuarioCorreo: "", esCelularArea: false, areaNombre: "", cargoId: "", cargoNuevo: false, cargo: "", ticket: "",
  tipo: "", deuda: false, activaSim: false, tipoActivacion: "", cedula: "", iccid: "",
  garantiaVigente: null, anteriorConservaEquipo: false, modeloAnterior: "", serialAnterior: "", imeiAnterior: "",
  responsableAnterior: "", diagnostico: "", observaciones: "", soportes: [],
};

// De la solicitud guardada a los campos del formulario
const aFormulario = (s) => {
  const f = { ...VACIO };
  for (const k of Object.keys(VACIO)) if (s[k] !== null && s[k] !== undefined) f[k] = s[k];
  return f;
};

export default function SolicitudCelular() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [cat, setCat] = useState(null);
  const [sol, setSol] = useState(null); // la solicitud guardada (null si es nueva)
  const [f, setF] = useState(VACIO);
  const [error, setError] = useState("");
  const [guardadoEn, setGuardadoEn] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [previas, setPrevias] = useState([]);
  const [continuar, setContinuar] = useState(false); // ya vio la alerta del historial y decidió seguir
  const ultimoCorreo = useRef("");

  useEffect(() => {
    api("/celulares/catalogo").then((c) => {
      setCat(c);
      if (!id && c.regionales.length === 1) setF((x) => ({ ...x, regionalId: c.regionales[0].id }));
    }).catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    if (!id) { setSol(null); setF(VACIO); return; }
    api(`/celulares/${id}`).then((s) => {
      setSol(s);
      setF(aFormulario(s));
      // Un borrador o una denegada que se retoma: revisa de una vez si hay solicitudes anteriores
      if (s.esMia && ["borrador", "denegada"].includes(s.estado)) revisarHistorial(s);
    }).catch((e) => setError(e.message));
  }, [id]);

  const editable = !sol || (sol.esMia && ["borrador", "denegada"].includes(sol.estado));
  const cambiar = (campo, valor) => setF((x) => ({ ...x, [campo]: valor }));
  const texto = (campo) => ({ value: f[campo] ?? "", onChange: (e) => cambiar(campo, e.target.value), disabled: !editable });

  // Historial: al salir del campo Usuario (o del nombre del área) y al abrir un borrador, busca solicitudes anteriores
  async function revisarHistorial(datos = { ...f, id: sol?.id }) {
    const correo = (datos.usuarioCorreo ?? "").trim().toLowerCase();
    const area = datos.esCelularArea ? (datos.areaNombre ?? "").trim() : "";
    const clave = `${correo}|${area}`;
    if (!correo.includes("@") || clave === ultimoCorreo.current) return;
    ultimoCorreo.current = clave;
    const q = new URLSearchParams({ correo, excluir: datos.id ?? 0 });
    if (area) q.set("area", area);
    try {
      const r = await api(`/celulares/historial?${q}`);
      setPrevias(r);
      setContinuar(false);
    } catch { /* si falla, no se bloquea el formulario */ }
  }

  const datosParaEnviar = () => ({
    ...f,
    // Con una sola regional, siempre va esa (también en borradores viejos que la dejaron vacía)
    regionalId: f.regionalId ? Number(f.regionalId) : cat?.regionales.length === 1 ? cat.regionales[0].id : null,
    cargoId: f.cargoId ? Number(f.cargoId) : null,
    tipo: f.tipo || null,
    tipoActivacion: f.tipoActivacion || null,
  });

  async function guardar() {
    setError("");
    setOcupado(true);
    try {
      const s = sol
        ? await api(`/celulares/${sol.id}`, { metodo: "PUT", datos: datosParaEnviar() })
        : await api("/celulares", { metodo: "POST", datos: datosParaEnviar() });
      setSol(s);
      setGuardadoEn(new Date());
      if (!sol) navigate(`/celulares/${s.id}`, { replace: true });
      return s;
    } catch (e) {
      setError(e.message);
      return null;
    } finally {
      setOcupado(false);
    }
  }

  async function enviar() {
    const s = await guardar();
    if (!s) return;
    setOcupado(true);
    try {
      await api(`/celulares/${s.id}/enviar`, { metodo: "POST" });
      navigate("/celulares", { state: { aviso: `Solicitud de ${s.usuarioCorreo} enviada.` } });
    } catch (e) {
      setError(e.message);
    } finally {
      setOcupado(false);
    }
  }

  async function borrar() {
    setOcupado(true);
    try {
      await api(`/celulares/${sol.id}`, { metodo: "DELETE" });
      navigate("/celulares", { replace: true });
    } catch (e) {
      setError(e.message);
      setOcupado(false);
    }
  }

  if (!cat) return (<><Encabezado /><main className="contenido"><p className="suave">{error || "Cargando…"}</p></main></>);

  const regional = cat.regionales.find((r) => r.id === Number(f.regionalId)) ?? sol?.regional;
  const conAnterior = cat.conEquipoAnterior.includes(f.tipo);
  const soportes = !f.tipo ? []
    : f.tipo === "renovacion"
      ? (f.garantiaVigente === null ? [] : cat.soportes.renovacion[f.garantiaVigente ? "conGarantia" : "sinGarantia"])
      : cat.soportes[f.tipo];
  // Lo que falta para enviar: lo calcula el servidor con lo último guardado; aquí se avisa antes
  const faltan = faltantesLocales(f, soportes, conAnterior);
  const bloqueadaPorHistorial = previas.length > 0 && !continuar;
  // Paso de la línea de tiempo: la denegada se marca en rojo en el lugar de "Aprobada"; la despachada completa todo
  // Fecha de cada paso, debajo de la línea de tiempo
  const fechasPaso = { borrador: sol?.creadaEn, enviada: sol?.fechaEnvio, aprobada: sol?.revisadaEn, en_lote: sol?.lote?.creadoEn, despachada: sol?.despachadaEn };
  const pasoActual = sol?.estado === "denegada" ? 2 : sol?.estado === "despachada" ? PASOS.length : PASOS.indexOf(sol?.estado ?? "borrador");

  return (
    <>
      <Encabezado />
      <main className="contenido contenido-celular">
        <Link to="/celulares" className="volver">← Solicitudes de celulares</Link>
        <div className="titulo-pagina">
          <h1>
            {sol ? `Celular para ${sol.usuarioCorreo ?? "…"}` : "Nueva solicitud de celular"}
            <Ayuda texto="Guarda cuando quieras, aunque falten datos. Enviar se habilita cuando todo está completo y los soportes del ticket están marcados." />
          </h1>
          {sol && <EstadoCelular estado={sol.estado} />}
        </div>

        {/* Línea de tiempo */}
        {sol && sol.estado !== "borrador" && (
          <ol className="linea-tiempo">
            {PASOS.map((p, i) => (
              <li key={p} className={i < pasoActual ? "hecho" : i === pasoActual ? (sol.estado === "denegada" ? "denegado" : "actual") : ""}>
                {i === 2 && sol.estado === "denegada" ? "Denegada" : ESTADOS[p]}
                {i <= pasoActual && fechasPaso[p] && <span className="fecha-paso">{fechaHora(fechasPaso[p])}</span>}
              </li>
            ))}
          </ol>
        )}

        {sol?.estado === "denegada" && (
          <p className="aviso-denegada">
            <b>Denegada:</b> {sol.motivoDenegacion}{sol.comentarioDenegacion ? `. ${sol.comentarioDenegacion}` : ""}.
            {sol.esMia && " Corrígela y envíala de nuevo."}
          </p>
        )}
        {sol?.estado === "despachada" && (
          <p className="aviso-ok">Despachada el {fecha(sol.despachadaEn)} con la guía <b>{sol.guiaDespacho}</b>.</p>
        )}

        <div className="solicitud-celular">
          <form className="tarjeta formulario formulario-ancho" onSubmit={(e) => e.preventDefault()}>
            {/* Solicitud */}
            <section>
              <h2>Solicitud</h2>
              <div className="fila fila-solicitud">
                {/* Quien tiene una sola regional (analistas y aprendices) no la elige: ITOM la pone sola */}
                {cat.regionales.length === 1 ? (
                  <div className="regional-fija">
                    <span className="etiqueta-campo">Regional</span>
                    <p className="campo-fijo">{cat.regionales[0].abreviacion} · {cat.regionales[0].nombre}</p>
                    {regional && <span className="suave bloque">Código {regional.codigo}{regional.direccion ? ` · ${regional.direccion}` : ""}</span>}
                  </div>
                ) : (
                  <label>Regional
                    <select value={f.regionalId} onChange={(e) => cambiar("regionalId", e.target.value)} disabled={!editable}>
                      <option value="">Elige la regional</option>
                      {cat.regionales.map((r) => <option key={r.id} value={r.id}>{r.abreviacion} · {r.nombre}</option>)}
                    </select>
                    {regional && <span className="suave bloque">Código {regional.codigo}{regional.direccion ? ` · ${regional.direccion}` : ""}</span>}
                  </label>
                )}
                <label>Usuario
                  <input type="email" placeholder="correo@empresa.com" {...texto("usuarioCorreo")} onBlur={() => revisarHistorial()} />
                </label>
                <label>Ticket de Aranda
                  <input {...texto("ticket")} />
                </label>
                {/* El cargo va abajo, más ancho, para que se vea completo */}
                <BuscadorCargo cargos={cat.cargos} f={f} setF={setF} editable={editable} />
              </div>

              <label className="interruptor">
                <input type="checkbox" checked={f.esCelularArea} disabled={!editable}
                  onChange={(e) => cambiar("esCelularArea", e.target.checked)} />
                <span className="riel" aria-hidden="true" />
                Es el celular de un área (segundo celular del usuario)
              </label>
              {f.esCelularArea && (
                <label className="campo-area">Área
                  <input placeholder="Ej.: Despachos" {...texto("areaNombre")} onBlur={() => revisarHistorial()} />
                </label>
              )}

              {previas.length > 0 && (
                <div className={`aviso-historial${continuar ? " visto" : ""}`}>
                  <p>
                    {f.esCelularArea ? "Ya se pidió un celular para esta área: " : "Este usuario ya tiene una solicitud: "}
                    {previas.map((p, i) => (
                      <span key={p.id}>{i > 0 && " · "}{fecha(p.fechaEnvio)} ({p.tipoTexto}, {ESTADOS[p.estado].toLowerCase()})</span>
                    ))}
                  </p>
                  {!continuar && (
                    <div className="acciones-fila">
                      <a className="boton-suave" href={`/celulares/${previas[0].id}`} target="_blank" rel="noreferrer">Ver solicitud anterior</a>
                      <button type="button" className="secundario pequeno" onClick={() => setContinuar(true)}>Continuar</button>
                    </div>
                  )}
                </div>
              )}

              <p className="etiqueta-grupo">Tipo de solicitud</p>
              <div className="chips-opcion" role="radiogroup">
                {opcionesTipo(cat.tipos).map(([valor, nombre, deuda]) => {
                  const elegido = f.tipo === valor && Boolean(f.deuda) === deuda;
                  return (
                    <button key={nombre} type="button" role="radio" aria-checked={elegido} disabled={!editable}
                      title={deuda ? "Ingresó hace más de 3 meses y no se le entregó celular" : undefined}
                      className={`chip-opcion${elegido ? " elegido" : ""}`}
                      onClick={() => setF((x) => ({ ...x, tipo: valor, deuda }))}>
                      {nombre}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Activación de SIM */}
            <section>
              <h2>Activación de SIM Card</h2>
              <label className="interruptor">
                <input type="checkbox" checked={f.activaSim} disabled={!editable} onChange={(e) => cambiar("activaSim", e.target.checked)} />
                <span className="riel" aria-hidden="true" />
                Activar una SIM Card con este celular
              </label>
              {f.activaSim && (
                <>
                  {editable && <p className="nota-sim">Solo si ya tienes el plástico de la SIM. Si no lo tienes, pídelo primero a Colaboración TI.</p>}
                  <div className="fila">
                    <label>Tipo de activación
                      <select {...texto("tipoActivacion")}>
                        <option value="">Elige</option>
                        {Object.entries(cat.activaciones).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                      </select>
                    </label>
                    <label>Cédula del usuario
                      <input inputMode="numeric" {...texto("cedula")} />
                    </label>
                    <label>ICCID
                      <input inputMode="numeric" className="mono" {...texto("iccid")} />
                    </label>
                  </div>
                </>
              )}
            </section>

            {/* Equipo anterior: reemplazo, renovación y hurto/pérdida */}
            {conAnterior && (
              <section>
                <h2>{f.tipo === "reemplazo" ? "Equipo del usuario anterior" : "Equipo que se reemplaza"}</h2>
                {f.tipo === "reemplazo" && (
                  <label className="interruptor">
                    <input type="checkbox" checked={f.anteriorConservaEquipo} disabled={!editable}
                      onChange={(e) => cambiar("anteriorConservaEquipo", e.target.checked)} />
                    <span className="riel" aria-hidden="true" />
                    El usuario anterior se quedó con el celular (por ejemplo, porque ascendió)
                  </label>
                )}
                {f.tipo === "renovacion" && (
                  <>
                    <p className="etiqueta-grupo">¿Tiene garantía vigente?</p>
                    <div className="chips-opcion">
                      {[[true, "Sí"], [false, "No"]].map(([v, t]) => (
                        <button key={t} type="button" disabled={!editable}
                          className={`chip-opcion${f.garantiaVigente === v ? " elegido" : ""}`} onClick={() => cambiar("garantiaVigente", v)}>
                          {t}
                        </button>
                      ))}
                    </div>
                  </>
                )}
                <div className="fila">
                  <label>Modelo<input {...texto("modeloAnterior")} /></label>
                  <label>Serial<input className="mono" {...texto("serialAnterior")} /></label>
                  <label>IMEI<input inputMode="numeric" className="mono" {...texto("imeiAnterior")} /></label>
                  <label>Responsable anterior<input type="email" placeholder="correo corporativo" {...texto("responsableAnterior")} /></label>
                </div>
                <label className="campo-diagnostico">Diagnóstico
                  <select {...texto("diagnostico")}>
                    <option value="">Elige el diagnóstico</option>
                    {cat.diagnosticos.map((g) => (
                      <optgroup key={g.grupo} label={g.grupo}>
                        {g.opciones.map((o) => <option key={o} value={o}>{o}</option>)}
                      </optgroup>
                    ))}
                  </select>
                </label>
              </section>
            )}

            {(editable || f.observaciones) && (
            <section>
              <label>Observaciones <span className="suave">(opcional)</span>
                <textarea rows="2" maxLength={500} {...texto("observaciones")} />
              </label>
            </section>
            )}

            {error && <p className="error">{error}</p>}

            {editable && (
              <div className="acciones-formulario">
                <button type="button" className="secundario" onClick={guardar} disabled={ocupado}>Guardar</button>
                <button type="button" onClick={enviar} disabled={ocupado || faltan.length > 0 || bloqueadaPorHistorial}
                  title={faltan.length ? `Falta: ${faltan.join(", ")}` : bloqueadaPorHistorial ? "Revisa la solicitud anterior o dale Continuar" : ""}>
                  {sol?.estado === "denegada" ? "Enviar de nuevo" : "Enviar"}
                </button>
                {guardadoEn && <span className="suave">Guardado {guardadoEn.toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit" })}</span>}
                {sol?.estado === "borrador" && (
                  <BotonIcono icono="eliminar" texto="Eliminar" peligro onClick={borrar} />
                )}
              </div>
            )}
            {editable && faltan.length > 0 && <p className="faltan">Para enviar falta: {faltan.join(", ")}.</p>}
          </form>

          <SoportesTommy
            soportes={soportes ?? []}
            marcados={f.soportes}
            ticket={f.ticket}
            soloLectura={!editable}
            onCambiar={(s) => cambiar("soportes", s)}
          />
        </div>
      </main>
    </>
  );
}

// Cargo: se escribe y salen los de la lista que coinciden, como en los buscadores de ITOM.
// Si no está, se pide como cargo nuevo y la gestora lo crea al revisar.
const plano = (x) => String(x ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
export function BuscadorCargo({ cargos, f, setF, editable }) {
  const [texto, setTexto] = useState("");
  const [abierto, setAbierto] = useState(false);
  const elegir = (datos) => { setF((x) => ({ ...x, ...datos })); setTexto(""); setAbierto(false); };

  // Ya elegido (de la lista o nuevo): se muestra en un recuadro con una x para cambiarlo
  if (f.cargoId || f.cargoNuevo || !editable) {
    const porCrear = f.cargoNuevo || (!f.cargoId && f.cargo);
    return (
      <div className="cargo-celular">
        {/* Una sola línea, del alto de un campo: el cargo largo se corta con "…" (completo al pasar el mouse) */}
        <span className="etiqueta-campo">Cargo</span>
        <p className="elegida">
          <span className="texto-elegido" title={f.cargo}>{f.cargo || "—"}</span>
          {porCrear && <span className="globo-cargo-nuevo" title="La gestora lo crea al revisar la solicitud">Nuevo</span>}
          {editable && (
            <button type="button" className="quitar-cargo" aria-label="Cambiar el cargo" title="Cambiar el cargo"
              onClick={() => elegir({ cargoId: "", cargoNuevo: false, cargo: "" })}>
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          )}
        </p>
      </div>
    );
  }

  const palabras = plano(texto).split(/\s+/).filter(Boolean);
  const coinciden = palabras.length
    ? cargos.filter((c) => palabras.every((p) => plano(`${c.nombre} ${c.area}`).includes(p))).slice(0, 12)
    : [];
  const exacto = cargos.find((c) => plano(c.nombre) === plano(texto.trim()));
  const limpio = texto.trim().replace(/\s+/g, " ");
  const nuevo = limpio.charAt(0).toUpperCase() + limpio.slice(1); // "analista de riesgos" → "Analista de riesgos"

  return (
    <div className="cargo-celular">
      <label>Cargo
        <input value={texto} disabled={!editable} placeholder="Escribe el cargo" maxLength={80}
          onChange={(e) => { setTexto(e.target.value); setAbierto(true); }}
          onFocus={() => setAbierto(true)} onBlur={() => setAbierto(false)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && coinciden[0]) { e.preventDefault(); elegir({ cargoId: coinciden[0].id, cargoNuevo: false, cargo: coinciden[0].nombre }); }
            if (e.key === "Escape") setAbierto(false);
          }} />
      </label>
      {abierto && nuevo.length >= 2 && (
        // onMouseDown evita que el campo pierda el foco antes del clic
        <ul className="sugerencias" onMouseDown={(e) => e.preventDefault()}>
          {coinciden.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => elegir({ cargoId: c.id, cargoNuevo: false, cargo: c.nombre })}>
                {c.nombre} <span className="suave">· {c.area}</span>
              </button>
            </li>
          ))}
          {coinciden.length === 0 && <li className="suave">No está en la lista</li>}
          {!exacto && (
            <li>
              <button type="button" className="pedir-nuevo" onClick={() => elegir({ cargoId: "", cargoNuevo: true, cargo: nuevo })}>
                Pedir "{nuevo}" como cargo nuevo
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

// Lo mismo que revisa el servidor, para avisar mientras se llena
function faltantesLocales(f, soportes, conAnterior) {
  const correo = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const v = (x) => !x || String(x).trim() === "";
  const r = [];
  if (!f.regionalId) r.push("regional");
  if (!correo.test(f.usuarioCorreo || "")) r.push("usuario");
  if (f.esCelularArea && v(f.areaNombre)) r.push("área");
  if (f.cargoNuevo ? v(f.cargo) : !f.cargoId) r.push("cargo");
  if (v(f.ticket)) r.push("ticket");
  if (!f.tipo) r.push("tipo de solicitud");
  if (f.activaSim) {
    if (!f.tipoActivacion) r.push("tipo de activación");
    if (!/^\d{5,12}$/.test(f.cedula || "")) r.push("cédula");
    if (!/^\d{18,20}F?$/i.test(f.iccid || "")) r.push("ICCID");
  }
  if (conAnterior) {
    if (f.tipo === "renovacion" && f.garantiaVigente === null) r.push("garantía");
    if (v(f.modeloAnterior)) r.push("modelo");
    if (v(f.serialAnterior)) r.push("serial");
    if (!/^\d{15}$/.test(f.imeiAnterior || "")) r.push("IMEI de 15 dígitos");
    if (!correo.test(f.responsableAnterior || "")) r.push("responsable anterior");
    if (!f.diagnostico) r.push("diagnóstico");
  }
  const sinMarcar = (soportes || []).filter((s) => !s.opcional && !f.soportes.includes(s.clave)).length;
  if (sinMarcar) r.push(`${sinMarcar} soporte${sinMarcar === 1 ? "" : "s"}`);
  return r;
}
// Tipos como chips: "Deuda" va aparte de "Ingreso" (es ingreso o es deuda), aunque se guarda como ingreso con deuda
export function opcionesTipo(tipos) {
  return Object.entries(tipos).flatMap(([valor, nombre]) => (valor === "ingreso" ? [[valor, nombre, false], [valor, "Deuda", true]] : [[valor, nombre, false]]));
}
