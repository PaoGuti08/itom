import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api.js";
import { fecha, hoy } from "../formato.js";
import { useSesion } from "../sesion.jsx";
import Encabezado from "../components/Encabezado.jsx";
import Ayuda from "../components/Ayuda.jsx";
import SoportesTommy from "../components/SoportesTommy.jsx";
import { BuscadorCargo, opcionesTipo } from "./SolicitudCelular.jsx";
import { DetalleSolicitud } from "./Compras.jsx";
import { fechaHora } from "../lib/celulares.jsx";

// CU05: la solicitud de compra (otros activos) se maneja igual que la de celulares; solo cambia el tipo de activo.
// Mismo formulario: regional, usuario, ticket, cargo, tipo de solicitud, deuda, equipo que se reemplaza con su
// diagnóstico y los soportes del ticket con Tommy. Luego la revisa la gestora en el corte del día 15.
const VACIO = {
  regionalId: "", usuarioDestino: "", paraTienda: false, tienda: "", ticket: "", cargoId: "", cargoNuevo: false, cargo: "",
  tipoEquipo: "", cantidad: 1, fecha: hoy(), tipo: "", deuda: false, serialActual: "", diagnostico: "", observaciones: "", soportes: [],
};
const PASOS = ["abierta", "aprobada", "despachada", "recibida", "cerrada"];
const NOMBRE_PASO = { abierta: "Enviada", aprobada: "Aprobada", despachada: "Despachada", recibida: "Recibida", cerrada: "Entregada" };
const ESTADO = { abierta: "Por revisar", aprobada: "Aprobada", denegada: "Denegada", recibida: "Recibida", cerrada: "Cerrada", anulada: "Anulada" };

const aFormulario = (s, cat) => ({
  ...VACIO,
  regionalId: cat.regionales.find((r) => r.abreviacion === s.regional)?.id ?? "",
  usuarioDestino: s.usuarioDestino ?? "", paraTienda: !s.usuarioDestino && Boolean(s.tienda), tienda: s.tienda ?? "",
  ticket: s.ticket, cargo: s.cargo ?? "", cargoId: cat.cargos.find((c) => c.nombre === s.cargo)?.id ?? "", cargoNuevo: Boolean(s.cargo) && !cat.cargos.some((c) => c.nombre === s.cargo),
  tipoEquipo: s.tipoEquipo, cantidad: s.cantidad, fecha: String(s.fecha).slice(0, 10), tipo: s.tipo, deuda: s.deuda,
  serialActual: s.equipoActual?.serial ?? "", diagnostico: s.diagnostico ?? "", observaciones: s.observaciones ?? "", soportes: s.soportes ?? [],
});

export default function SolicitudCompra() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { usuario } = useSesion();
  const registra = ["gestor", "coordinador", "analista"].includes(usuario.rol);
  const esGestor = usuario.rol === "gestor";
  const [cat, setCat] = useState(null);
  const [sol, setSol] = useState(null);
  const [f, setF] = useState(VACIO);
  const [equipo, setEquipo] = useState(null); // el equipo que se reemplaza, buscado en ITOM
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    api("/compras/catalogo").then((c) => {
      setCat(c);
      if (!id && c.regionales.length === 1) setF((x) => ({ ...x, regionalId: c.regionales[0].id }));
    }).catch((e) => setError(e.message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!id) { setSol(null); return; }
    if (!cat) return;
    api(`/compras/solicitudes/${id}`).then((s) => {
      if (s.tipo === "renovacion_obsolescencia") return navigate(`/renovacion?vista=solicitudes&solicitud=${s.id}`, { replace: true });
      setSol(s);
      setF(aFormulario(s, cat));
      if (s.equipoActual) buscarEquipo(s.equipoActual.serial);
    }).catch((e) => setError(e.message));
  }, [id, cat]); // eslint-disable-line react-hooks/exhaustive-deps

  const editable = registra && (!sol || sol.estado === "denegada");
  const cambiar = (campo, valor) => setF((x) => ({ ...x, [campo]: valor }));
  const texto = (campo) => ({ value: f[campo] ?? "", onChange: (e) => cambiar(campo, e.target.value), disabled: !editable });

  // Al salir del campo Serial: busca el equipo en ITOM y muestra modelo, responsable y ubicación
  async function buscarEquipo(serial = f.serialActual) {
    const s = serial.trim().toUpperCase().replace(/\s/g, "");
    if (s.length < 3) { setEquipo(null); return; }
    try {
      const r = await api(`/activos/buscar?q=${encodeURIComponent(s)}`);
      setEquipo(r.find((a) => a.serial === s) ?? { noEsta: s });
    } catch { setEquipo(null); }
  }

  async function enviar() {
    setError("");
    setOcupado(true);
    const regional = cat.regionales.find((r) => r.id === Number(f.regionalId));
    const datos = {
      ticket: f.ticket, regional: regional?.abreviacion ?? "", tipoEquipo: f.tipoEquipo, cantidad: Number(f.cantidad), fecha: f.fecha,
      tipo: f.tipo, deuda: f.tipo === "ingreso" && f.deuda,
      usuarioDestino: f.paraTienda ? "" : f.usuarioDestino, tienda: f.paraTienda ? f.tienda : "", cargo: f.paraTienda ? "" : f.cargo,
      serialActual: conAnterior ? f.serialActual : "", diagnostico: conAnterior ? f.diagnostico : "",
      observaciones: f.observaciones, soportes: f.soportes,
    };
    try {
      const s = sol
        ? await api(`/compras/solicitudes/${sol.id}`, { metodo: "PUT", datos })
        : await api("/compras/solicitudes", { metodo: "POST", datos });
      if (sol) { setSol(s); setF(aFormulario(s, cat)); } else navigate(`/compras/${s.id}`, { replace: true });
    } catch (e) {
      setError(e.message);
    } finally {
      setOcupado(false);
    }
  }

  if (!cat || (id && !sol)) return (<><Encabezado /><main className="contenido"><p className="suave">{error || "Cargando…"}</p></main></>);

  const regional = cat.regionales.find((r) => r.id === Number(f.regionalId));
  const conAnterior = cat.conEquipoAnterior.includes(f.tipo);
  const soportes = f.tipo ? cat.soportes[f.tipo][f.paraTienda ? "paraTienda" : "conUsuario"] : [];
  const faltan = faltantes(f, soportes, conAnterior);
  // Fecha de cada paso, debajo de la línea de tiempo
  const ultima = (campo) => sol?.entregas.map((e) => e[campo]).filter(Boolean).sort().at(-1);
  const fechasPaso = {
    abierta: sol?.creadoEn, aprobada: sol?.revisadaEn, despachada: sol && sol.recibidas >= sol.cantidad ? ultima("fechaDespacho") : null,
    recibida: sol && sol.recibidas >= sol.cantidad ? ultima("fechaRecepcion") : null,
    cerrada: sol?.estado === "cerrada" ? ultima("fechaEntrega") : null,
  };
  const pasoActual = sol?.estado === "denegada" ? 1 : sol?.estado === "cerrada" ? PASOS.length : PASOS.indexOf(sol?.estado);

  return (
    <>
      <Encabezado />
      <main className="contenido contenido-celular">
        <Link to="/compras" className="volver">← Solicitudes de compra</Link>
        <div className="titulo-pagina">
          <h1>
            {sol ? `${sol.tipoEquipo} para ${sol.usuarioDestino ?? `la tienda ${sol.tienda}`}` : "Nueva solicitud de compra"}
            <Ayuda texto="Igual que en celulares: Enviar se habilita cuando todo está completo y los soportes del ticket están marcados. La gestora la revisa en el corte del día 15." />
          </h1>
          {sol && <span className={`estado estado-cel-${{ abierta: "enviada", recibida: "en_lote", cerrada: "despachada", anulada: "borrador" }[sol.estado] ?? sol.estado}`}>{ESTADO[sol.estado]}</span>}
        </div>

        {/* Línea de tiempo */}
        {sol && sol.estado !== "anulada" && (
          <ol className="linea-tiempo">
            {PASOS.map((p, i) => (
              <li key={p} className={i < pasoActual ? "hecho" : i === pasoActual ? (sol.estado === "denegada" ? "denegado" : "actual") : ""}>
                {i === 1 && sol.estado === "denegada" ? "Denegada" : NOMBRE_PASO[p]}
                {i <= pasoActual && fechasPaso[p] && <span className="fecha-paso">{i >= 2 ? fecha(fechasPaso[p]) : fechaHora(fechasPaso[p])}</span>}
              </li>
            ))}
          </ol>
        )}
        {sol?.estado === "denegada" && (
          <p className="aviso-denegada"><b>Denegada:</b> {sol.motivoDenegacion}. {registra && "Corrígela y envíala de nuevo."}</p>
        )}
        {sol?.estado === "abierta" && <p className="aviso-ok">Entra en la revisión de la gestora de la {sol.corte.toLowerCase()} (día 15 a las 11:59 p. m. o el siguiente día hábil).</p>}
        {sol?.estado === "anulada" && <p className="aviso-denegada"><b>Anulada.</b> {sol.observaciones}</p>}

        <div className="solicitud-celular">
          <div className="columna-solicitud">
          <form className="tarjeta formulario formulario-ancho" onSubmit={(e) => e.preventDefault()}>
            <section>
              <h2>Solicitud</h2>
              <div className="fila fila-solicitud">
                {cat.regionales.length === 1 ? (
                  <div className="regional-fija">
                    <span className="etiqueta-campo">Regional</span>
                    <p className="campo-fijo">{cat.regionales[0].abreviacion} · {cat.regionales[0].nombre}</p>
                    <span className="suave bloque">Código {cat.regionales[0].codigo}</span>
                  </div>
                ) : (
                  <label>Regional
                    <select value={f.regionalId} onChange={(e) => cambiar("regionalId", e.target.value)} disabled={!editable}>
                      <option value="">Elige la regional</option>
                      {cat.regionales.map((r) => <option key={r.id} value={r.id}>{r.abreviacion} · {r.nombre}</option>)}
                    </select>
                    {regional && <span className="suave bloque">Código {regional.codigo}</span>}
                  </label>
                )}
                {f.paraTienda ? (
                  <label>Tienda<input placeholder="Código de la tienda" {...texto("tienda")} /></label>
                ) : (
                  <label>Usuario<input type="email" placeholder="correo@empresa.com" {...texto("usuarioDestino")} /></label>
                )}
                <label>Ticket de Aranda<input {...texto("ticket")} /></label>
                {!f.paraTienda && <BuscadorCargo cargos={cat.cargos} f={f} setF={setF} editable={editable} />}
              </div>

              <label className="interruptor">
                <input type="checkbox" checked={f.paraTienda} disabled={!editable} onChange={(e) => cambiar("paraTienda", e.target.checked)} />
                <span className="riel" aria-hidden="true" />
                El equipo es para una tienda (no para un usuario)
              </label>

              <div className="fila">
                <label>Tipo de equipo
                  <select {...texto("tipoEquipo")}>
                    <option value="">Elige el tipo de equipo</option>
                    {cat.tiposEquipo.map((t) => <option key={t.id} value={t.nombre}>{t.nombre}</option>)}
                  </select>
                </label>
                <label>Cantidad<input type="number" min="1" max="500" {...texto("cantidad")} disabled={!editable || conAnterior} /></label>
                <label>Fecha<input type="date" max={hoy()} {...texto("fecha")} /></label>
              </div>

              <p className="etiqueta-grupo">Tipo de solicitud</p>
              <div className="chips-opcion" role="radiogroup">
                {opcionesTipo(cat.tipos).map(([valor, nombre, deuda]) => {
                  const elegido = f.tipo === valor && Boolean(f.deuda) === deuda;
                  return (
                    <button key={nombre} type="button" role="radio" aria-checked={elegido} disabled={!editable}
                      title={deuda ? "Ingresó hace más de 3 meses y no se le entregó el equipo" : undefined}
                      className={`chip-opcion${elegido ? " elegido" : ""}`}
                      onClick={() => setF((x) => ({ ...x, tipo: valor, deuda, ...(cat.conEquipoAnterior.includes(valor) ? { cantidad: 1 } : {}) }))}>
                      {nombre}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Equipo que se reemplaza: reemplazo y hurto/pérdida */}
            {conAnterior && (
              <section>
                <h2>Equipo que se reemplaza</h2>
                <div className="fila">
                  <label>Serial (registrado en ITOM)
                    <input className="mono" {...texto("serialActual")} onBlur={() => buscarEquipo()} />
                    {equipo?.serial && (
                      <span className="suave bloque">
                        {equipo.modelo.tipo.nombre} {equipo.modelo.modelo} · {equipo.responsable ?? "sin responsable"}
                        {equipo.tienda ? ` · tienda ${equipo.tienda.codigoTienda}` : ""} · {equipo.regional?.abreviacion}
                      </span>
                    )}
                    {equipo?.noEsta && <span className="error bloque">El serial {equipo.noEsta} no está en ITOM</span>}
                  </label>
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
                <button type="button" onClick={enviar} disabled={ocupado || faltan.length > 0} title={faltan.length ? `Falta: ${faltan.join(", ")}` : ""}>
                  {sol?.estado === "denegada" ? "Enviar de nuevo" : "Enviar"}
                </button>
                <button type="button" className="secundario" onClick={() => navigate("/compras")}>Cancelar</button>
              </div>
            )}
            {editable && faltan.length > 0 && <p className="faltan">Para enviar falta: {faltan.join(", ")}.</p>}
          </form>


          {/* Después de enviada: recepción por serial y entrega (y anular, para la gestora) */}
          {sol && sol.estado !== "denegada" && sol.estado !== "anulada" && (
            <DetalleSolicitud id={sol.id} registra={registra} esGestor={esGestor} embebido
              onCambio={(n) => { if (n) { setSol(n); setF(aFormulario(n, cat)); } }} />
          )}
          </div>

          <SoportesTommy soportes={soportes} marcados={f.soportes} ticket={f.ticket} soloLectura={!editable} onCambiar={(s) => cambiar("soportes", s)} />
        </div>
      </main>
    </>
  );
}

// Lo mismo que revisa el servidor, para avisar mientras se llena
function faltantes(f, soportes, conAnterior) {
  const v = (x) => !x || String(x).trim() === "";
  const r = [];
  if (!f.regionalId) r.push("regional");
  if (f.paraTienda ? v(f.tienda) : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.usuarioDestino || "")) r.push(f.paraTienda ? "tienda" : "usuario");
  if (v(f.ticket)) r.push("ticket");
  if (!f.tipoEquipo) r.push("tipo de equipo");
  if (!(Number(f.cantidad) >= 1)) r.push("cantidad");
  if (!f.tipo) r.push("tipo de solicitud");
  if (conAnterior) {
    if (v(f.serialActual)) r.push("serial del equipo que se reemplaza");
    if (!f.diagnostico) r.push("diagnóstico");
  }
  const sinMarcar = soportes.filter((s) => !s.opcional && !f.soportes.includes(s.clave)).length;
  if (sinMarcar) r.push(`${sinMarcar} soporte${sinMarcar === 1 ? "" : "s"}`);
  return r;
}
