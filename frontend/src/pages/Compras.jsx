import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api.js";
import { fecha, hoy } from "../formato.js";
import { descargarExcel } from "../lib/excel.js";
import { useSesion } from "../sesion.jsx";
import Encabezado from "../components/Encabezado.jsx";

// CU05 Gestionar solicitudes de equipos (RF09, RF10, RF11): solicitud con ticket → orden de compra →
// recepción por serial → entrega. La renovación por obsolescencia (RF12) es un motivo más de la solicitud.
export const MOTIVOS = {
  ingreso: "Ingreso", deuda: "Deuda", renovacion_obsolescencia: "Renovación por obsolescencia",
  cambio_herramientas: "Cambio de herramientas", encargo_ascenso: "Encargo o ascenso", hurto_perdida: "Hurto o pérdida", reemplazo: "Reemplazo",
};
const ESTADOS = { abierta: "Abierta", en_compra: "En compra", recibida: "Recibida", cerrada: "Cerrada", anulada: "Anulada" };

export default function Compras() {
  const [params, setParams] = useSearchParams();
  const { usuario } = useSesion();
  const vista = params.get("vista") === "ordenes" ? "ordenes" : "solicitudes";
  const registra = ["gestor", "coordinador", "analista"].includes(usuario.rol);
  const esGestor = usuario.rol === "gestor";
  // Desde Renovación: /compras?nueva=renovacion&serial=...
  const prellenado = params.get("nueva") === "renovacion" ? { motivo: "renovacion_obsolescencia", serialActual: params.get("serial") ?? "", tipoEquipo: params.get("tipo") ?? "" } : null;

  return (
    <>
      <Encabezado />
      <main className="contenido ancho">
        <Link to="/" className="volver">← Inicio</Link>
        <h1>Solicitudes de compra</h1>
        <div className="pestanas">
          <button type="button" className={`enlace pestana${vista === "solicitudes" ? " activa" : ""}`} onClick={() => setParams({})}>Solicitudes</button>
          <button type="button" className={`enlace pestana${vista === "ordenes" ? " activa" : ""}`} onClick={() => setParams({ vista: "ordenes" })}>Órdenes de compra</button>
        </div>
        {vista === "solicitudes"
          ? <Solicitudes registra={registra} esGestor={esGestor} prellenado={prellenado} />
          : <Ordenes esGestor={esGestor} />}
      </main>
    </>
  );
}

// ---------- Solicitudes ----------
function Solicitudes({ registra, esGestor, prellenado }) {
  const [filtro, setFiltro] = useState({ estado: "", motivo: "", q: "" });
  const [lista, setLista] = useState(null);
  const [error, setError] = useState("");
  const [nueva, setNueva] = useState(Boolean(prellenado));
  const [abierta, setAbierta] = useState(null);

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
      await descargarExcel(`solicitudes-compra-${hoy()}.xlsx`, [{
        nombre: "Solicitudes",
        columnas: [
          { titulo: "Ticket", ancho: 12, valor: (s) => s.ticket },
          { titulo: "Fecha", ancho: 12, valor: (s) => fecha(s.fecha) },
          { titulo: "Regional", ancho: 9, valor: (s) => s.regional },
          { titulo: "Tienda", ancho: 10, valor: (s) => s.tienda },
          { titulo: "Tipo de equipo", ancho: 22, valor: (s) => s.tipoEquipo },
          { titulo: "Cantidad", ancho: 9, valor: (s) => s.cantidad },
          { titulo: "Motivo", ancho: 26, valor: (s) => MOTIVOS[s.motivo] },
          { titulo: "Usuario", ancho: 30, valor: (s) => s.usuarioDestino },
          { titulo: "Cargo", ancho: 24, valor: (s) => s.cargo },
          { titulo: "Equipo actual", ancho: 16, valor: (s) => s.equipoActual?.serial ?? "" },
          { titulo: "Diagnóstico", ancho: 26, valor: (s) => s.diagnostico },
          { titulo: "Orden de compra", ancho: 14, valor: (s) => s.ordenCompra?.numero ?? "" },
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
          {Object.entries(ESTADOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select value={filtro.motivo} onChange={(e) => cambiar("motivo", e.target.value)} aria-label="Motivo">
          <option value="">Todos los motivos</option>
          {Object.entries(MOTIVOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button type="button" className="secundario" onClick={exportar} disabled={!lista?.length}>Exportar a Excel</button>
        {registra && <button type="button" onClick={() => { setNueva(true); setAbierta(null); }}>Nueva solicitud</button>}
      </div>

      {nueva && <FormSolicitud inicial={prellenado} onListo={() => { setNueva(false); cargar(); }} onCancelar={() => setNueva(false)} />}
      {abierta && (
        <DetalleSolicitud id={abierta} registra={registra} esGestor={esGestor}
          onCambio={() => cargar()} onCerrar={() => setAbierta(null)} />
      )}

      {error && <p className="error">{error}</p>}
      <section className="tarjeta tabla-contenedor">
        {lista && (
          <div className="cifras">
            <div><strong>{cuenta("abierta")}</strong><span>abiertas</span></div>
            <div><strong>{cuenta("en_compra")}</strong><span>en compra</span></div>
            <div><strong>{cuenta("recibida")}</strong><span>recibidas por entregar</span></div>
            <div><strong>{cuenta("cerrada")}</strong><span>cerradas</span></div>
          </div>
        )}
        {!lista ? <p className="nota suave">Cargando…</p> : lista.length === 0 ? <p className="nota suave">No hay solicitudes con este filtro.</p> : (
          <table className="tabla">
            <thead><tr><th>Ticket</th><th>Fecha</th><th>Regional</th><th>Equipo</th><th>Motivo</th><th>Para</th><th>Orden</th><th>Estado</th></tr></thead>
            <tbody>
              {lista.map((s) => (
                <tr key={s.id} onClick={() => { setAbierta(s.id); setNueva(false); }}>
                  <td className="mono">{s.ticket}</td>
                  <td className="sin-corte">{fecha(s.fecha)}</td>
                  <td>{s.regional}</td>
                  <td>{s.tipoEquipo}{s.cantidad > 1 && <> × {s.cantidad}</>}</td>
                  <td>{MOTIVOS[s.motivo]}{s.equipoActual && <><br /><span className="suave mono">{s.equipoActual.serial}</span></>}</td>
                  <td>{s.usuarioDestino ?? s.tienda}{s.cargo && <><br /><span className="suave">{s.cargo}</span></>}</td>
                  <td>{s.ordenCompra?.numero ?? "—"}</td>
                  <td className="sin-corte">{ESTADOS[s.estado]}<br /><span className="suave">{s.recibidas}/{s.cantidad} recibidas · {s.entregadas} entregadas</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}

function FormSolicitud({ inicial, onListo, onCancelar }) {
  const [tipos, setTipos] = useState([]);
  const [regionales, setRegionales] = useState([]);
  const [f, setF] = useState({
    ticket: "", motivo: inicial?.motivo ?? "ingreso", tipoEquipo: inicial?.tipoEquipo ?? "", cantidad: 1, regional: "", tienda: "",
    usuarioDestino: "", cargo: "", serialActual: inicial?.serialActual ?? "", diagnostico: "", fecha: hoy(), observaciones: "",
  });
  const [error, setError] = useState("");
  const campo = (k) => ({ value: f[k], onChange: (e) => setF({ ...f, [k]: e.target.value }) });
  const renovacion = f.motivo === "renovacion_obsolescencia";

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
      <h2>Nueva solicitud</h2>
      <div className="fila">
        <label>Ticket<input {...campo("ticket")} required placeholder="Ticket de la mesa de ayuda" /></label>
        <label>Motivo<select {...campo("motivo")}>{Object.entries(MOTIVOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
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

function DetalleSolicitud({ id, registra, esGestor, onCambio, onCerrar }) {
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
      setS(await api(ruta, { metodo, datos }));
      setSerial("");
      onCambio();
    } catch (err) {
      setError(err.message);
    }
  }

  if (!s) return <section className="tarjeta">{error ? <p className="error">{error}</p> : <p className="suave">Cargando…</p>}</section>;
  return (
    <section className="tarjeta formulario form-conectividad">
      <div className="titulo-con-accion">
        <h2>Solicitud {s.ticket} · {s.tipoEquipo}{s.cantidad > 1 ? ` × ${s.cantidad}` : ""}</h2>
        <button type="button" className="secundario" onClick={onCerrar}>Cerrar</button>
      </div>
      <p className="suave">
        {MOTIVOS[s.motivo]} · {ESTADOS[s.estado]} · {s.regional}{s.tienda ? ` · tienda ${s.tienda}` : ""} · para {s.usuarioDestino ?? s.nombreTienda}
        {s.equipoActual && <> · renueva <Link to={`/activos/${s.equipoActual.id}`}>{s.equipoActual.serial}</Link></>}
        {s.ordenCompra && <> · orden {s.ordenCompra.numero} ({s.ordenCompra.proveedor})</>}
      </p>
      {s.diagnostico && <p>{s.diagnostico}</p>}
      {s.observaciones && <p className="suave">{s.observaciones}</p>}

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

      {registra && s.estado === "en_compra" && (
        <form className="buscador" onSubmit={(e) => { e.preventDefault(); hacer(`/compras/solicitudes/${s.id}/recepciones`, "POST", { serial, fecha: hoy() }); }}>
          <input value={serial} onChange={(e) => setSerial(e.target.value)} placeholder="Serial recibido (ya registrado en Activos)" required />
          <button type="submit">Registrar recepción</button>
        </form>
      )}
      {s.estado === "abierta" && <p className="suave">Para recibir equipos, la gestora asocia esta solicitud a una orden de compra.</p>}

      {esGestor && s.recibidas === 0 && ["abierta", "en_compra"].includes(s.estado) && (
        <form className="buscador" onSubmit={(e) => { e.preventDefault(); hacer(`/compras/solicitudes/${s.id}/anular`, "POST", { motivo: motivoAnular }); }}>
          <input value={motivoAnular} onChange={(e) => setMotivoAnular(e.target.value)} placeholder="Motivo para anular" required />
          <button type="submit" className="secundario">Anular</button>
        </form>
      )}
      {error && <p className="error">{error}</p>}
    </section>
  );
}

// ---------- Órdenes de compra ----------
function Ordenes({ esGestor }) {
  const [ordenes, setOrdenes] = useState(null);
  const [abiertas, setAbiertas] = useState([]);
  const [f, setF] = useState({ numero: "", proveedor: "", fecha: hoy() });
  const [elegidas, setElegidas] = useState([]);
  const [error, setError] = useState("");
  const [nueva, setNueva] = useState(false);

  function cargar() {
    api("/compras/ordenes").then(setOrdenes).catch((err) => setError(err.message));
    api("/compras/solicitudes?estado=abierta").then(setAbiertas).catch(() => {});
  }
  useEffect(() => cargar(), []);

  async function crear(e) {
    e.preventDefault();
    setError("");
    try {
      await api("/compras/ordenes", { metodo: "POST", datos: { ...f, solicitudes: elegidas } });
      setNueva(false);
      setElegidas([]);
      setF({ numero: "", proveedor: "", fecha: hoy() });
      cargar();
    } catch (err) {
      setError(err.message);
    }
  }
  const alternar = (id) => setElegidas(elegidas.includes(id) ? elegidas.filter((x) => x !== id) : [...elegidas, id]);

  return (
    <>
      {esGestor && (
        <div className="acciones">
          <button type="button" onClick={() => setNueva(true)} disabled={abiertas.length === 0}>Nueva orden de compra</button>
          <span className="suave">{abiertas.length} solicitudes abiertas sin orden</span>
        </div>
      )}
      {nueva && (
        <form className="tarjeta formulario form-conectividad" onSubmit={crear}>
          <h2>Nueva orden de compra</h2>
          <div className="fila">
            <label>Número<input value={f.numero} onChange={(e) => setF({ ...f, numero: e.target.value })} required /></label>
            <label>Proveedor<input value={f.proveedor} onChange={(e) => setF({ ...f, proveedor: e.target.value })} required /></label>
            <label>Fecha<input type="date" value={f.fecha} max={hoy()} onChange={(e) => setF({ ...f, fecha: e.target.value })} /></label>
          </div>
          <p className="etiqueta-campo">Solicitudes que entran en la orden ({elegidas.length})</p>
          <div className="ficha-scroll">
            <table className="tabla compacta">
              <thead><tr><th></th><th>Ticket</th><th>Regional</th><th>Equipo</th><th>Motivo</th><th>Para</th></tr></thead>
              <tbody>
                {abiertas.map((s) => (
                  <tr key={s.id} onClick={() => alternar(s.id)}>
                    <td><input type="checkbox" checked={elegidas.includes(s.id)} readOnly /></td>
                    <td className="mono">{s.ticket}</td><td>{s.regional}</td>
                    <td>{s.tipoEquipo}{s.cantidad > 1 ? ` × ${s.cantidad}` : ""}</td><td>{MOTIVOS[s.motivo]}</td><td>{s.usuarioDestino ?? s.tienda}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {error && <p className="error">{error}</p>}
          <div className="acciones">
            <button type="submit" disabled={elegidas.length === 0}>Crear orden</button>
            <button type="button" className="secundario" onClick={() => setNueva(false)}>Cancelar</button>
          </div>
        </form>
      )}
      {!nueva && error && <p className="error">{error}</p>}
      <section className="tarjeta tabla-contenedor">
        {!ordenes ? <p className="nota suave">Cargando…</p> : ordenes.length === 0 ? <p className="nota suave">Aún no hay órdenes de compra.</p> : (
          <table className="tabla">
            <thead><tr><th>Número</th><th>Proveedor</th><th>Fecha</th><th>Solicitudes</th><th>Unidades recibidas</th></tr></thead>
            <tbody>
              {ordenes.map((o) => (
                <tr key={o.id}>
                  <td className="mono">{o.numero}</td><td>{o.proveedor}</td><td>{fecha(o.fecha)}</td><td>{o.solicitudes}</td>
                  <td>{o.recibidas} de {o.unidades}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
