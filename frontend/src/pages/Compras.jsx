import { Fragment, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api.js";
import { fecha, hoy } from "../formato.js";
import { descargarExcel } from "../lib/excel.js";
import { useSesion } from "../sesion.jsx";
import Encabezado from "../components/Encabezado.jsx";
import BotonIcono from "../components/BotonIcono.jsx";
import Ayuda from "../components/Ayuda.jsx";

// CU05 Gestionar solicitudes de equipos (RF09, RF10, RF11): solicitud con ticket → revisión de la gestora
// (corte del día 15, como los celulares) → recepción por serial → entrega. Se maneja igual que la de celulares:
// tipo de solicitud, deuda, equipo que se reemplaza con diagnóstico y soportes del ticket (formulario en SolicitudCompra.jsx).
// La renovación por obsolescencia (RF12) va aparte, en su propio menú: solo ticket e información general.
const TIPOS = { ingreso: "Ingreso", reemplazo: "Reemplazo", encargo_ascenso: "Encargo/Ascenso", hurto_perdida: "Hurto/Pérdida", cambio_jd: "Cambio de herramientas JD" };
const tipoDe = (s) => s.tipoTexto; // "Deuda" ya viene como tipo (es ingreso o es deuda)
const ESTADOS = { abierta: "Abierta", aprobada: "Aprobada", denegada: "Denegada", recibida: "Recibida", cerrada: "Cerrada", anulada: "Anulada" };
// 29 nov, 10:00 a. m.
const corto = (f) => new Date(f).toLocaleString("es-CO", { timeZone: "America/Bogota", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).replace(" de ", " ");
const cuando = (f) => new Date(f).toLocaleString("es-CO", { timeZone: "America/Bogota", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

// Pestañas de la lista, como en celulares: cada una agrupa uno o más estados
const PESTANAS_LISTA = [
  { clave: "todas", texto: "Todas", estados: null },
  { clave: "abierta", texto: "Por revisar", estados: ["abierta"] },
  { clave: "denegada", texto: "Denegadas", estados: ["denegada"] },
  { clave: "proceso", texto: "En proceso", estados: ["aprobada", "recibida"] },
  { clave: "cerrada", texto: "Entregadas", estados: ["cerrada"] },
  { clave: "anulada", texto: "Anuladas", estados: ["anulada"] },
];
const ESTADO_PILDORA = { abierta: "enviada", aprobada: "aprobada", denegada: "denegada", recibida: "en_lote", cerrada: "despachada", anulada: "borrador" };
const TEXTO_ESTADO = { abierta: "Por revisar", aprobada: "Aprobada", denegada: "Denegada", recibida: "Recibida", cerrada: "Entregada", anulada: "Anulada" };
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
// Cierre del corte en curso: día 15 a las 11:59 p. m. (si cae sábado o domingo, el lunes siguiente)
function cierreEnCurso() {
  const ahora = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Bogota" }));
  const cierre = (a, m) => { const d = new Date(a, m, 15); d.setDate(15 + ({ 6: 2, 0: 1 }[d.getDay()] ?? 0)); d.setHours(23, 59); return d; };
  let c = cierre(ahora.getFullYear(), ahora.getMonth());
  if (ahora > c) c = cierre(ahora.getFullYear(), ahora.getMonth() + 1);
  return `${DIAS[c.getDay()]} ${c.getDate()} de ${MESES[c.getMonth()]}, 11:59 p. m.`;
}

export default function Compras({ vista = "lista" }) {
  const { usuario } = useSesion();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const esGestor = usuario.rol === "gestor";
  const registra = ["gestor", "coordinador", "analista"].includes(usuario.rol);
  // Enlaces viejos (?vista=… o ?solicitud=id)
  useEffect(() => {
    if (params.get("solicitud")) navigate(`/compras/${params.get("solicitud")}`, { replace: true });
    else if (params.get("vista")) navigate(`/compras/${params.get("vista")}`, { replace: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (vista === "revision" && esGestor) {
    return (
      <>
        <Encabezado />
        <main className="contenido extra-ancho revision-celulares">
          <Link to="/compras" className="volver">← Solicitudes de compra</Link>
          <div className="titulo-pagina">
            <h1>Revisión de compras<Ayuda texto="Marca lo que verificaste en el ticket y aprueba o deniega. Entra lo enviado hasta el día 15 a las 11:59 p. m. (o el siguiente día hábil)." /></h1>
          </div>
          <Revision />
        </main>
      </>
    );
  }
  if (vista === "aprobadas") {
    return (
      <>
        <Encabezado />
        <main className="contenido ancho">
          <Link to="/compras" className="volver">← Solicitudes de compra</Link>
          <div className="titulo-pagina"><h1>Compras aprobadas<Ayuda texto="Las aprobadas de cada corte. Ábrelas para registrar la recepción por serial y la entrega." /></h1></div>
          <Aprobadas />
        </main>
      </>
    );
  }
  return <ListaCompras registra={registra} esGestor={esGestor} />;
}

// Lista de solicitudes de compra: igual que la de celulares
function ListaCompras({ registra, esGestor }) {
  const navigate = useNavigate();
  const [lista, setLista] = useState(null);
  const [error, setError] = useState("");
  const [pestana, setPestana] = useState("todas");
  const [buscar, setBuscar] = useState("");

  useEffect(() => {
    api("/compras/solicitudes?ambito=compras").then(setLista).catch((e) => setError(e.message));
  }, []);

  const cuenta = (p) => (lista ?? []).filter((s) => !p.estados || p.estados.includes(s.estado)).length;
  const actual = PESTANAS_LISTA.find((p) => p.clave === pestana);
  const q = buscar.trim().toLowerCase();
  const visibles = (lista ?? [])
    .filter((s) => !actual.estados || actual.estados.includes(s.estado))
    .filter((s) => !q || [s.usuarioDestino, s.ticket, s.tienda, s.cargo, s.tipoEquipo].some((v) => v?.toLowerCase().includes(q)));

  return (
    <>
      <Encabezado />
      <main className="contenido extra-ancho lista-celulares">
        <Link to="/" className="volver">← Inicio</Link>
        <div className="titulo-pagina">
          <h1>
            Solicitudes de compra
            <Ayuda texto="Se manejan igual que las de celulares; solo cambia el tipo de activo. La gestora revisa lo enviado hasta el día 15 a las 11:59 p. m. (o el siguiente día hábil). Las denegadas vuelven aquí con el motivo para corregirlas." />
          </h1>
          <div className="acciones-titulo">
            <Link to="/compras/aprobadas" className="boton secundario">Aprobadas</Link>
            {esGestor && <Link to="/compras/revision" className="boton secundario">Revisar</Link>}
            {registra && <Link to="/compras/nueva" className="boton">Nueva solicitud</Link>}
          </div>
        </div>

        {registra && (
          <p className="aviso-cierre">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
              <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
            </svg>
            Hora límite para la compra del mes: <b>{cierreEnCurso()}</b>
          </p>
        )}

        <div className="barra-filtros barra-celulares">
          <div className="pestanas">
            {PESTANAS_LISTA.map((p) => (
              <button key={p.clave} type="button" className={`enlace pestana${pestana === p.clave ? " activa" : ""}${p.clave === "denegada" && cuenta(p) > 0 ? " con-error" : ""}`}
                onClick={() => setPestana(p.clave)}>
                {p.texto} <span className="cuenta">{cuenta(p)}</span>
              </button>
            ))}
          </div>
          <div className="derecha">
            <input type="search" placeholder="Buscar usuario, ticket o equipo" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
          </div>
        </div>

        {error && <p className="error">{error}</p>}
        <section className="tarjeta tabla-contenedor">
          {!lista ? (
            <p className="nota suave">Cargando…</p>
          ) : visibles.length === 0 ? (
            <p className="nota suave">{lista.length === 0 ? "Aún no hay solicitudes de compra." : "No hay solicitudes en esta vista."}</p>
          ) : (
            <table className="tabla lista-compras">
              <thead>
                <tr><th>Usuario</th><th>Equipo</th><th className="numero">Cant.</th><th>Tipo</th><th>Regional</th><th>Ticket</th><th>Estado</th><th>Diligenció</th><th>Actualizada</th></tr>
              </thead>
              <tbody>
                {visibles.map((s) => (
                  <tr key={s.id} className="clic" onClick={() => navigate(`/compras/${s.id}`)}>
                    <td>
                      {s.usuarioDestino ?? <>Tienda {s.tienda}</>}
                      {s.usuarioDestino ? s.cargo && <span className="suave bloque">{s.cargo}</span> : s.nombreTienda && <span className="suave bloque">{s.nombreTienda}</span>}
                    </td>
                    <td>{s.tipoEquipo}</td>
                    <td className="numero">{s.cantidad}</td>
                    <td>{s.tipoTexto}</td>
                    <td>{s.regional}</td>
                    <td className="mono">{s.ticket}</td>
                    <td>
                      <span className={`estado estado-cel-${ESTADO_PILDORA[s.estado]}`} title={s.estado === "denegada" ? s.motivoDenegacion : undefined}>{TEXTO_ESTADO[s.estado]}</span>
                      {["aprobada", "recibida"].includes(s.estado) && <span className="suave bloque">{s.recibidas}/{s.cantidad} recibidas</span>}
                    </td>
                    <td>{s.creadoPor}</td>
                    <td className="suave">{corto(s.revisadaEn && new Date(s.revisadaEn) > new Date(s.creadoEn) ? s.revisadaEn : s.creadoEn)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </main>
    </>
  );
}

// ---------- Solicitudes ----------
// ámbito "compras" (otros activos, con revisión) o "renovacion" (renovación por obsolescencia: aparte, sin revisión).
// La página de Renovación usa este mismo listado con ámbito "renovacion".
export function Solicitudes({ ambito, registra, esGestor, prellenado, inicial }) {
  const renov = ambito === "renovacion";
  const navigate = useNavigate();
  const [filtro, setFiltro] = useState({ ambito, estado: "", tipo: "", q: "" });
  const [lista, setLista] = useState(null);
  const [error, setError] = useState("");
  const [nueva, setNueva] = useState(Boolean(prellenado));
  const [abierta, setAbierta] = useState(renov ? inicial : null);
  // Las de compras se abren en su propia página, como las de celulares
  useEffect(() => { if (!renov && inicial) navigate(`/compras/${inicial}`, { replace: true }); }, [renov, inicial]); // eslint-disable-line react-hooks/exhaustive-deps

  function cargar(f = filtro) {
    const q = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
    setLista(null);
    api(`/compras/solicitudes${q ? `?${q}` : ""}`).then(setLista).catch((err) => setError(err.message));
  }
  useEffect(() => cargar(), []); // eslint-disable-line react-hooks/exhaustive-deps

  function cambiar(campo, valor) {
    const f = { ...filtro, [campo]: valor };
    setFiltro(f);
    if (campo !== "q") cargar(f);
  }

  async function exportar() {
    try {
      await descargarExcel(`solicitudes-${renov ? "renovacion" : "compra"}-${hoy()}.xlsx`, [{
        nombre: "Solicitudes",
        columnas: [
          { titulo: "Ticket", ancho: 12, valor: (s) => s.ticket },
          { titulo: "Fecha", ancho: 12, valor: (s) => fecha(s.fecha) },
          { titulo: "Regional", ancho: 9, valor: (s) => s.regional },
          { titulo: "Tienda", ancho: 10, valor: (s) => s.tienda },
          { titulo: "Tipo de equipo", ancho: 22, valor: (s) => s.tipoEquipo },
          { titulo: "Cantidad", ancho: 9, valor: (s) => s.cantidad },
          { titulo: "Tipo", ancho: 26, valor: (s) => (renov ? s.tipoTexto : tipoDe(s)) },
          { titulo: "Usuario", ancho: 30, valor: (s) => s.usuarioDestino },
          { titulo: "Cargo", ancho: 24, valor: (s) => s.cargo },
          { titulo: "Equipo actual", ancho: 16, valor: (s) => s.equipoActual?.serial ?? "" },
          { titulo: "Diagnóstico", ancho: 26, valor: (s) => s.diagnostico },
          ...(renov ? [] : [{ titulo: "Corte", ancho: 24, valor: (s) => s.corte }]),
          { titulo: "Recibidas", ancho: 9, valor: (s) => s.recibidas },
          { titulo: "Entregadas", ancho: 9, valor: (s) => s.entregadas },
          { titulo: "Seriales", ancho: 30, valor: (s) => s.entregas.map((e) => e.serial).join(", ") },
          { titulo: "Estado", ancho: 11, valor: (s) => ESTADOS[s.estado] },
        ],
        filas: lista,
      }]);
    } catch (err) {
      setError(`No se pudo exportar: ${err.message}`);
    }
  }

  const cuenta = (e) => lista?.filter((s) => s.estado === e).length ?? 0;
  return (
    <>
      <div className="acciones filtros-conectividad">
        <form className="buscador" onSubmit={(e) => { e.preventDefault(); cargar(); }}>
          <input value={filtro.q} onChange={(e) => cambiar("q", e.target.value)} placeholder="Ticket o usuario" />
          <button type="submit" className="secundario">Buscar</button>
        </form>
        <select value={filtro.estado} onChange={(e) => cambiar("estado", e.target.value)} aria-label="Estado">
          <option value="">Todos los estados</option>
          {Object.entries(ESTADOS).filter(([k]) => !renov || !["abierta", "denegada"].includes(k)).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        {!renov && (
          <select value={filtro.tipo} onChange={(e) => cambiar("tipo", e.target.value)} aria-label="Tipo">
            <option value="">Todos los tipos</option>
            {Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        )}
        <button type="button" className="secundario" onClick={exportar} disabled={!lista?.length}>Exportar a Excel</button>
        {registra && <button type="button" onClick={() => (renov ? (setNueva(true), setAbierta(null)) : navigate("/compras/nueva"))}>Nueva solicitud</button>}
      </div>

      {nueva && <FormSolicitud ambito={ambito} inicial={prellenado} onListo={() => { setNueva(false); cargar(); }} onCancelar={() => setNueva(false)} />}
      {abierta && (
        <DetalleSolicitud id={abierta} registra={registra} esGestor={esGestor}
          onCambio={() => cargar()} onCerrar={() => setAbierta(null)} />
      )}

      {error && <p className="error">{error}</p>}
      <section className="tarjeta tabla-contenedor">
        {lista && (
          <div className="cifras">
            {!renov && <div><strong>{cuenta("abierta")}</strong><span>abiertas</span></div>}
            <div><strong>{cuenta("aprobada")}</strong><span>{renov ? "por recibir" : "aprobadas"}</span></div>
            {!renov && <div><strong>{cuenta("denegada")}</strong><span>denegadas</span></div>}
            <div><strong>{cuenta("recibida")}</strong><span>recibidas por entregar</span></div>
            <div><strong>{cuenta("cerrada")}</strong><span>cerradas</span></div>
          </div>
        )}
        {!lista ? <p className="nota suave">Cargando…</p> : lista.length === 0 ? <p className="nota suave">No hay solicitudes con este filtro.</p> : (
          <table className="tabla">
            <thead><tr><th>Ticket</th><th>Fecha</th><th>Regional</th><th>Equipo</th><th className="numero">Cantidad</th><th>{renov ? "Equipo actual" : "Tipo"}</th><th>Para</th>{!renov && <th>Corte</th>}<th>Estado</th></tr></thead>
            <tbody>
              {lista.map((s) => (
                <tr key={s.id} onClick={() => (renov ? (setAbierta(s.id), setNueva(false)) : navigate(`/compras/${s.id}`))}>
                  <td className="mono">{s.ticket}</td>
                  <td className="sin-corte">{fecha(s.fecha)}</td>
                  <td>{s.regional}</td>
                  <td>{s.tipoEquipo}</td>
                  <td className="numero">{s.cantidad}</td>
                  <td>{renov ? <span className="mono">{s.equipoActual?.serial}</span> : tipoDe(s)}{!renov && s.equipoActual && <><br /><span className="suave mono">{s.equipoActual.serial}</span></>}</td>
                  <td>{s.usuarioDestino ?? s.tienda}{s.cargo && <><br /><span className="suave">{s.cargo}</span></>}</td>
                  {!renov && <td className="sin-corte">{s.corte.replace("Compra de ", "")}</td>}
                  <td>{ESTADOS[s.estado]}{["aprobada", "recibida"].includes(s.estado) && <><span className="suave bloque">{s.recibidas}/{s.cantidad} recibidas</span>{s.entregadas > 0 && <span className="suave bloque">{s.entregadas} entregadas</span>}</>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}

function FormSolicitud({ ambito, inicial, onListo, onCancelar }) {
  const [tipos, setTipos] = useState([]);
  const [regionales, setRegionales] = useState([]);
  const [f, setF] = useState({
    ticket: "", tipo: "renovacion_obsolescencia", tipoEquipo: inicial?.tipoEquipo ?? "", cantidad: 1, regional: "", tienda: "",
    usuarioDestino: "", cargo: "", serialActual: inicial?.serialActual ?? "", diagnostico: "", fecha: hoy(), observaciones: "",
  });
  const [error, setError] = useState("");
  const campo = (k) => ({ value: f[k], onChange: (e) => setF({ ...f, [k]: e.target.value }) });
  const renovacion = true; // la de compras usa la página SolicitudCompra

  useEffect(() => {
    Promise.all([api("/catalogos/tipos"), api("/catalogos/regionales")])
      .then(([t, r]) => { setTipos(t); setRegionales(r); })
      .catch((err) => setError(err.message));
  }, []);

  async function guardar(e) {
    e.preventDefault();
    setError("");
    try {
      await api("/compras/solicitudes", { metodo: "POST", datos: f });
      onListo();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <form className="tarjeta formulario form-conectividad" onSubmit={guardar}>
      <h2>{renovacion ? "Nueva solicitud de renovación" : "Nueva solicitud"}</h2>
      {renovacion && <p className="suave">Solo el ticket y la información general: no pasa por revisión.</p>}
      <div className="fila">
        <label>Ticket<input {...campo("ticket")} required placeholder="Ticket de la mesa de ayuda" /></label>
        <label>Fecha<input type="date" {...campo("fecha")} max={hoy()} /></label>
      </div>
      <div className="fila">
        <label>Tipo de equipo
          <select {...campo("tipoEquipo")} required>
            <option value="">Seleccione…</option>
            {tipos.map((t) => <option key={t.id} value={t.nombre}>{t.nombre}</option>)}
          </select>
        </label>
        <label>Cantidad<input type="number" min="1" {...campo("cantidad")} /></label>
        {renovacion && <label>Serial del equipo que se renueva<input {...campo("serialActual")} required /></label>}
      </div>
      <div className="fila">
        <label>Regional
          <select {...campo("regional")} required={!renovacion}>
            <option value="">{renovacion ? "La del equipo actual" : "Seleccione…"}</option>
            {regionales.map((r) => <option key={r.id} value={r.abreviacion}>{r.abreviacion}</option>)}
          </select>
        </label>
        <label>Tienda (si es para una tienda)<input {...campo("tienda")} placeholder="Código de tienda" /></label>
        <label>Usuario<input {...campo("usuarioDestino")} placeholder={renovacion ? "El responsable del equipo actual" : "Correo de quien lo recibe"} /></label>
        <label>Cargo<input {...campo("cargo")} /></label>
      </div>
      <label>Diagnóstico u observaciones<input {...campo("diagnostico")} placeholder={renovacion ? "Por qué se renueva: lentitud, garantía vencida…" : ""} /></label>
      {error && <p className="error">{error}</p>}
      <div className="acciones">
        <button type="submit">Guardar</button>
        <button type="button" className="secundario" onClick={onCancelar}>Cancelar</button>
      </div>
    </form>
  );
}

// Línea de tiempo de la renovación por obsolescencia (sin revisión): Solicitado → Comprado → Despachado → Entregada
function LineaRenovacion({ s }) {
  if (s.estado === "anulada") return null;
  const todas = s.cantidad > 0 && s.recibidas >= s.cantidad;
  const ultima = (campo) => s.entregas.map((e) => e[campo]).filter(Boolean).sort().at(-1);
  const pasos = [
    ["Solicitado", s.creadoEn, cuando],
    ["Comprado", todas ? ultima("fechaCompra") : null, fecha],
    ["Despachado", todas ? ultima("fechaDespacho") : null, fecha],
    ["Entregada", s.estado === "cerrada" ? ultima("fechaEntrega") : null, fecha],
  ];
  const actual = s.estado === "cerrada" ? 4 : todas ? 3 : 1;
  return (
    <ol className="linea-tiempo">
      {pasos.map(([nombre, f, formato], i) => (
        <li key={nombre} className={i < actual ? "hecho" : i === actual ? "actual" : ""}>
          {nombre}
          {i < actual && f && <span className="fecha-paso">{formato(f)}</span>}
        </li>
      ))}
    </ol>
  );
}

// Recepción, entrega y anulación. "embebido": dentro de la página de la solicitud (sin repetir los datos de arriba)
export function DetalleSolicitud({ id, registra, esGestor, onCambio, onCerrar, embebido = false }) {
  const [s, setS] = useState(null);
  const [serial, setSerial] = useState("");
  const [acta, setActa] = useState(false);
  const [motivoAnular, setMotivoAnular] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    api(`/compras/solicitudes/${id}`).then(setS).catch((err) => setError(err.message));
  }, [id]);

  async function hacer(ruta, metodo, datos) {
    setError("");
    try {
      const n = await api(ruta, { metodo, datos });
      setS(n);
      setSerial("");
      onCambio(n);
    } catch (err) {
      setError(err.message);
    }
  }

  if (!s) return <section className="tarjeta">{error ? <p className="error">{error}</p> : <p className="suave">Cargando…</p>}</section>;
  return (
    <section className="tarjeta formulario form-conectividad">
      {!embebido && <>
      <div className="titulo-con-accion">
        <h2>Solicitud {s.ticket} · {s.tipoEquipo} · {s.cantidad} {s.cantidad === 1 ? "unidad" : "unidades"}</h2>
        <button type="button" className="secundario" onClick={onCerrar}>Cerrar</button>
      </div>
      <p className="suave">
        {s.tipoTexto} · {ESTADOS[s.estado]} · {s.regional}{s.tienda ? ` · tienda ${s.tienda}` : ""} · para {s.usuarioDestino ?? s.nombreTienda}
        {s.equipoActual && <> · renueva <Link to={`/activos/${s.equipoActual.id}`}>{s.equipoActual.serial}</Link></>}
        {s.tipo !== "renovacion_obsolescencia" && <> · {s.corte}</>}
      </p>
      {s.tipo === "renovacion_obsolescencia" && <LineaRenovacion s={s} />}
      {s.estado === "denegada" && <p className="error">Motivo: {s.motivoDenegacion}</p>}
      {s.diagnostico && <p>{s.diagnostico}</p>}
      {s.observaciones && <p className="suave">{s.observaciones}</p>}
      </>}

      <h3>Equipos recibidos ({s.recibidas} de {s.cantidad})</h3>
      {s.entregas.length === 0 ? <p className="suave">Aún no llega ningún equipo.</p> : (
        <table className="tabla compacta">
          <thead><tr><th>Serial</th><th>Modelo</th><th>Recibido</th><th>Entregado</th><th>Acta</th><th></th></tr></thead>
          <tbody>
            {s.entregas.map((e) => (
              <tr key={e.id}>
                <td><Link to={`/activos/${e.activoId}`} className="mono">{e.serial}</Link></td>
                <td>{e.modelo}</td>
                <td>{fecha(e.fechaRecepcion)}</td>
                <td>{e.fechaEntrega ? fecha(e.fechaEntrega) : "—"}</td>
                <td>{e.fechaEntrega ? (e.actaFirmada ? "Firmada" : <span className="texto-alerta">Pendiente</span>) : "—"}</td>
                <td>
                  {registra && !e.fechaEntrega && (
                    <button type="button" className="secundario pequeno" onClick={() => hacer(`/compras/entregas/${e.id}/entregar`, "POST", { fecha: hoy(), actaFirmada: acta })}>Entregar hoy</button>
                  )}
                  {registra && e.fechaEntrega && !e.actaFirmada && (
                    <button type="button" className="secundario pequeno" onClick={() => hacer(`/compras/entregas/${e.id}/acta`, "PATCH")}>Acta firmada</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {registra && s.entregas.some((e) => !e.fechaEntrega) && (
        <label className="opcion"><input type="checkbox" checked={acta} onChange={(e) => setActa(e.target.checked)} /> Se entrega con el acta firmada</label>
      )}

      {registra && s.estado === "aprobada" && (
        <form className="buscador" onSubmit={(e) => { e.preventDefault(); hacer(`/compras/solicitudes/${s.id}/recepciones`, "POST", { serial, fecha: hoy() }); }}>
          <input value={serial} onChange={(e) => setSerial(e.target.value)} placeholder="Serial recibido (ya registrado en Activos)" required />
          <button type="submit">Registrar recepción</button>
        </form>
      )}
      {!embebido && s.estado === "abierta" && <p className="suave">Entra en la revisión de la gestora de la {s.corte.toLowerCase()} (corte: día 15 a las 11:59 p. m. o el siguiente día hábil).</p>}
      {!embebido && registra && s.estado === "denegada" && (
        <div className="acciones">
          <button type="button" onClick={() => hacer(`/compras/solicitudes/${s.id}/reenviar`, "POST", {})}>Corregida: enviar de nuevo</button>
        </div>
      )}

      {esGestor && s.recibidas === 0 && ["abierta", "aprobada", "denegada"].includes(s.estado) && (
        <form className="buscador" onSubmit={(e) => { e.preventDefault(); hacer(`/compras/solicitudes/${s.id}/anular`, "POST", { motivo: motivoAnular }); }}>
          <input value={motivoAnular} onChange={(e) => setMotivoAnular(e.target.value)} placeholder="Motivo para anular" required />
          <button type="submit" className="secundario">Anular</button>
        </form>
      )}
      {error && <p className="error">{error}</p>}
    </section>
  );
}

// ---------- Revisión de la gestora (como la de celulares; corte del día 15) ----------
// Columnas de checks, las mismas de celulares; cada solicitud usa las de su tipo
const COLUMNAS = [
  { clave: "correo_da", texto: "Correo DA", ayuda: "El correo del usuario está activo en DA (no aplica si el equipo es para una tienda)" },
  { clave: "solicitud", texto: "Solicitud", ayuda: "Solicitud TH, o Solicitud de usuario en hurto o pérdida" },
  { clave: "ok_dr", texto: "Aprobación", ayuda: "OK del Director Regional, Gerente Administrativo Regional o Nacional" },
  { clave: "fiscalia", texto: "FUNC", ayuda: "Formato Único de Noticia Criminal, con serial en el relato de los hechos" },
];
const PESTANAS = [
  { clave: "abierta", texto: "Por revisar", filtro: (s) => s.estado === "abierta" && !s.despuesDelCierre },
  { clave: "aprobada", texto: "Aprobadas por recibir", filtro: (s) => s.estado === "aprobada" },
  { clave: "denegada", texto: "Denegadas este corte", filtro: (s) => s.estado === "denegada" },
  { clave: "siguiente", texto: "Corte en curso", filtro: (s) => s.despuesDelCierre },
];

function Revision() {
  const [datos, setDatos] = useState(null);
  const [pestana, setPestana] = useState("abierta");
  const [denegando, setDenegando] = useState(null); // { id, motivo, comentario }
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => { api("/compras/revision").then(setDatos).catch((e) => setError(e.message)); }, []);

  async function accion(id, paso, cuerpo) {
    setError("");
    setOcupado(true);
    try {
      const s = await api(`/compras/solicitudes/${id}/${paso}`, { metodo: paso === "verificacion" ? "PUT" : "POST", datos: cuerpo });
      const despuesDelCierre = s.estado === "abierta" && new Date(s.creadoEn) >= new Date(datos.inicio);
      setDatos((d) => ({ ...d, solicitudes: d.solicitudes.map((x) => (x.id === id ? { ...s, despuesDelCierre } : x)) }));
      setDenegando(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setOcupado(false);
    }
  }

  if (!datos) return <p className="suave">{error || "Cargando…"}</p>;
  const filtroDe = (clave) => PESTANAS.find((p) => p.clave === clave).filtro;
  const lista = datos.solicitudes.filter(filtroDe(pestana));
  const cuenta = (clave) => datos.solicitudes.filter(filtroDe(clave)).length;
  const conEstado = ["denegada", "siguiente"].includes(pestana);
  const columnas = COLUMNAS.filter((c) => lista.some((s) => s.verificacionesLista.some((v) => v.clave === c.clave)));
  return (
    <>
      <p className="nota-siguiente">
        Por revisar: <b>{datos.anterior}</b>. Lo que se registre hasta el {cuando(datos.cierre)} entra en la <b>{datos.nombre.toLowerCase()}</b>.
      </p>
      {error && <p className="error">{error}</p>}
      <div className="pestanas ">
        {PESTANAS.map((p) => (
          <button key={p.clave} type="button" className={`enlace pestana${pestana === p.clave ? " activa" : ""}`} onClick={() => setPestana(p.clave)}>
            {p.texto} <span className="cuenta">{cuenta(p.clave)}</span>
          </button>
        ))}
      </div>
      <section className="tarjeta tabla-contenedor revision-celulares">
        {lista.length === 0 ? <p className="nota suave">No hay solicitudes en esta vista.</p> : (
          <table className="tabla">
            <thead><tr><th>Regional</th><th>Ticket</th><th>Equipo</th><th className="numero">Cant.</th><th>Tipo</th><th>Para</th>{columnas.map((c) => <th key={c.clave} className="col-check" title={c.ayuda}>{c.texto}</th>)}<th>Registrada</th>{conEstado && <th>Estado</th>}<th></th></tr></thead>
            <tbody>
              {lista.map((s) => {
                const aplica = Object.fromEntries(s.verificacionesLista.map((v) => [v.clave, v.texto]));
                const completa = s.verificacionesLista.every((v) => s.verificacion?.[v.clave]);
                return (
                <Fragment key={s.id}>
                  <tr>
                    <td>{s.regional}</td>
                    <td><Link to={`/compras/${s.id}`} className="mono">{s.ticket}</Link></td>
                    <td>{s.tipoEquipo}</td>
                  <td className="numero">{s.cantidad}</td>
                    <td>{tipoDe(s)}{s.equipoActual && <><br /><span className="suave mono">{s.equipoActual.serial}</span></>}{s.diagnostico && <><br /><span className="suave">{s.diagnostico}</span></>}</td>
                    <td>{s.usuarioDestino ?? s.tienda}{s.cargo && <><br /><span className="suave">{s.cargo}</span></>}</td>
                    {columnas.map((c) => (
                      <td key={c.clave} className="col-check">
                        {aplica[c.clave] ? (
                          <label className="check-revision" title={aplica[c.clave]}>
                            <input type="checkbox" aria-label={aplica[c.clave]} checked={!!s.verificacion?.[c.clave]}
                              disabled={s.estado !== "abierta" || ocupado} onChange={() => accion(s.id, "verificacion", { clave: c.clave, valor: !s.verificacion?.[c.clave] })} />
                            {c.clave === "solicitud" && <span className="suave tipo-solicitud">{aplica[c.clave] === "Solicitud TH" ? "TH" : "Usuario"}</span>}
                          </label>
                        ) : <span className="vacio-celda">—</span>}
                      </td>
                    ))}
                    <td className="suave sin-corte">{corto(s.creadoEn)}<br />{s.creadoPor}</td>
                    {conEstado && <td>{ESTADOS[s.estado]}{s.estado === "denegada" && <><br /><span className="suave">{s.motivoDenegacion}</span></>}</td>}
                    <td>
                      <div className="acciones-fila">
                        {s.estado === "abierta" && (
                          <>
                            <BotonIcono icono="aprobar" texto={completa ? "Aprobar" : "Aprobar: marca primero las revisiones"} disabled={!completa || ocupado} onClick={() => accion(s.id, "aprobar")} />
                            <BotonIcono icono="denegar" texto="Denegar" peligro onClick={() => setDenegando({ id: s.id, motivo: "", comentario: "" })} />
                          </>
                        )}
                        {["aprobada", "denegada"].includes(s.estado) && s.recibidas === 0 && (
                          <BotonIcono icono="reactivar" texto="Deshacer: volver a por revisar" disabled={ocupado} onClick={() => accion(s.id, "deshacer")} />
                        )}
                      </div>
                    </td>
                  </tr>
                  {denegando?.id === s.id && (
                    <tr className="fila-denegar">
                      <td colSpan={(conEstado ? 9 : 8) + columnas.length}>
                        <div className="denegar">
                          <label>Motivo
                            <select value={denegando.motivo} onChange={(e) => setDenegando({ ...denegando, motivo: e.target.value })}>
                              <option value="">Elige el motivo</option>
                              {datos.motivos.map((m) => <option key={m} value={m}>{m}</option>)}
                            </select>
                          </label>
                          <label className="comentario">Comentario {denegando.motivo !== "Otro" && <span className="suave">(opcional)</span>}
                            <input maxLength={200} value={denegando.comentario} onChange={(e) => setDenegando({ ...denegando, comentario: e.target.value })} />
                          </label>
                          <button type="button" className="pequeno boton-peligro" onClick={() => accion(s.id, "denegar", { motivo: denegando.motivo, comentario: denegando.comentario })}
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
    </>
  );
}

// ---------- Aprobadas, por corte: aquí se registra la recepción y la entrega ----------
function Aprobadas() {
  const navigate = useNavigate();
  const [cortes, setCortes] = useState(null);
  const [error, setError] = useState("");
  const cargar = () => api("/compras/aprobadas").then(setCortes).catch((e) => setError(e.message));
  useEffect(() => { cargar(); }, []);

  if (!cortes) return <p className="suave">{error || "Cargando…"}</p>;
  return (
    <>
      {cortes.length === 0 && <section className="tarjeta"><p className="nota suave">Aún no hay solicitudes aprobadas.</p></section>}
      {cortes.map((c) => {
        const unidades = c.solicitudes.reduce((t, s) => t + s.cantidad, 0);
        const recibidas = c.solicitudes.reduce((t, s) => t + s.recibidas, 0);
        return (
          <section key={c.nombre} className="tarjeta tabla-contenedor">
            <div className="titulo-con-accion encabezado-corte">
              <h2>{c.nombre}</h2>
              <span className="suave">{c.solicitudes.length} solicitudes · {recibidas} de {unidades} unidades recibidas</span>
            </div>
            <table className="tabla">
              <thead><tr><th>Ticket</th><th>Regional</th><th>Equipo</th><th className="numero">Cantidad</th><th>Tipo</th><th>Para</th><th>Estado</th></tr></thead>
              <tbody>
                {c.solicitudes.map((s) => (
                  <tr key={s.id} onClick={() => navigate(`/compras/${s.id}`)}>
                    <td className="mono">{s.ticket}</td>
                    <td>{s.regional}</td>
                    <td>{s.tipoEquipo}</td>
                  <td className="numero">{s.cantidad}</td>
                    <td>{tipoDe(s)}</td>
                    <td>{s.usuarioDestino ?? s.tienda}</td>
                    <td>{ESTADOS[s.estado]}<span className="suave bloque">{s.recibidas}/{s.cantidad} recibidas</span>{s.entregadas > 0 && <span className="suave bloque">{s.entregadas} entregadas</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })}
    </>
  );
}
