import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api.js";
import { fecha } from "../formato.js";
import { descargarExcel } from "../lib/excel.js";
import { useSesion } from "../sesion.jsx";
import Encabezado from "../components/Encabezado.jsx";

// CU07 Gestionar conectividad y casos (RF13, RF14): los canales de internet de cada tienda y los casos con el operador.
// Consultan gestor, subgerencia, coordinador, analista y Colaboración TI (con su alcance); registra el gestor.
export const ENLACES = { principal: "Principal", respaldo: "Respaldo", satelital: "Satelital" };
export const ESTADOS_SERVICIO = { en_instalacion: "En instalación", activo: "Activo", suspendido: "Suspendido", cancelado: "Cancelado" };
const MOTIVOS = { apertura: "Apertura", migracion: "Migración", traslado: "Traslado", remodelacion: "Remodelación" };
export const ESTADOS_CASO = {
  abierto: "Abierto", en_validacion_operador: "En validación del operador", escalado: "Escalado",
  visita_programada: "Visita programada", pendiente_tienda: "Pendiente de la tienda",
  solucionado_por_validar: "Solucionado por validar", cerrado: "Cerrado",
};
const FALLAS = ["Sin servicio", "Intermitencia", "Lentitud", "Daño de equipo", "Otro"];
// Un caso abierto sin avance del operador por más de 4 horas se resalta
const HORAS_ALERTA = 4;

export const duracion = (min) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")} min`);
const fechaHora = (v) => (v ? new Date(v).toLocaleString("es-CO", { dateStyle: "short", timeStyle: "short" }) : "—");
// Valor para <input type="datetime-local"> en la hora local
const local = (v) => {
  const d = v ? new Date(v) : new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const vacio = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v === "" ? null : v]));

export default function Conectividad() {
  const [params, setParams] = useSearchParams();
  const vista = params.get("vista") === "casos" ? "casos" : "servicios";
  const { usuario } = useSesion();
  const puedeRegistrar = usuario.rol === "gestor";

  return (
    <>
      <Encabezado />
      <main className="contenido ancho">
        <Link to="/" className="volver">← Inicio</Link>
        <h1>Conectividad</h1>
        <div className="pestanas">
          <button type="button" className={`enlace pestana${vista === "servicios" ? " activa" : ""}`} onClick={() => setParams({})}>Servicios por tienda</button>
          <button type="button" className={`enlace pestana${vista === "casos" ? " activa" : ""}`} onClick={() => setParams({ vista: "casos" })}>Casos</button>
        </div>
        {vista === "servicios" ? <Servicios puedeRegistrar={puedeRegistrar} /> : <Casos puedeRegistrar={puedeRegistrar} />}
      </main>
    </>
  );
}

// ---------- Servicios ----------
function Servicios({ puedeRegistrar }) {
  const [operadores, setOperadores] = useState([]);
  const [filtro, setFiltro] = useState({ tienda: "", operador: "", estado: "" });
  const [lista, setLista] = useState(null);
  const [error, setError] = useState("");
  const [editando, setEditando] = useState(null); // null, "nuevo" o el servicio

  useEffect(() => {
    api("/conectividad/operadores").then(setOperadores).catch(() => {});
  }, []);

  function cargar(f = filtro) {
    const q = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
    setLista(null);
    api(`/conectividad/servicios${q ? `?${q}` : ""}`).then(setLista).catch((err) => setError(err.message));
  }
  useEffect(() => cargar(), []); // eslint-disable-line react-hooks/exhaustive-deps

  function cambiar(campo, valor) {
    const f = { ...filtro, [campo]: valor };
    setFiltro(f);
    if (campo !== "tienda") cargar(f);
  }

  async function exportar() {
    try {
      await descargarExcel(`servicios-conectividad-${new Date().toISOString().slice(0, 10)}.xlsx`, [{
        nombre: "Servicios",
        columnas: [
          { titulo: "Tienda", ancho: 10, valor: (s) => s.tienda.codigo },
          { titulo: "Nombre", ancho: 28, valor: (s) => s.tienda.nombre },
          { titulo: "Estado tienda", ancho: 8, valor: (s) => s.tienda.estado },
          { titulo: "Regional", ancho: 9, valor: (s) => s.tienda.regional },
          { titulo: "Operador", ancho: 14, valor: (s) => s.operador },
          { titulo: "Código del servicio", ancho: 18, valor: (s) => s.idOperador },
          { titulo: "Enlace", ancho: 11, valor: (s) => ENLACES[s.tipoEnlace] },
          { titulo: "Estado", ancho: 14, valor: (s) => ESTADOS_SERVICIO[s.estado] },
          { titulo: "Motivo", ancho: 13, valor: (s) => MOTIVOS[s.motivo] ?? "" },
          { titulo: "Contrato", ancho: 12, valor: (s) => s.contrato },
          { titulo: "Instalación", ancho: 12, valor: (s) => fecha(s.fechaInstalacion) },
          { titulo: "Fin de permanencia", ancho: 14, valor: (s) => fecha(s.finPermanencia) },
          { titulo: "Cancelación", ancho: 12, valor: (s) => fecha(s.fechaCancelacion) },
          { titulo: "Observaciones", ancho: 30, valor: (s) => s.observaciones },
        ],
        filas: lista,
      }]);
    } catch (err) {
      setError(`No se pudo exportar: ${err.message}`);
    }
  }

  const activos = lista?.filter((s) => s.estado === "activo").length ?? 0;
  return (
    <>
      <div className="acciones filtros-conectividad">
        <form className="buscador" onSubmit={(e) => { e.preventDefault(); cargar(); }}>
          <input value={filtro.tienda} onChange={(e) => cambiar("tienda", e.target.value)} placeholder="Código de tienda" />
          <button type="submit" className="secundario">Buscar</button>
        </form>
        <select value={filtro.operador} onChange={(e) => cambiar("operador", e.target.value)} aria-label="Operador">
          <option value="">Todos los operadores</option>
          {operadores.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
        </select>
        <select value={filtro.estado} onChange={(e) => cambiar("estado", e.target.value)} aria-label="Estado">
          <option value="">Todos los estados</option>
          {Object.entries(ESTADOS_SERVICIO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button type="button" className="secundario" onClick={exportar} disabled={!lista?.length}>Exportar a Excel</button>
        {puedeRegistrar && <button type="button" onClick={() => setEditando("nuevo")}>Nuevo servicio</button>}
      </div>

      {editando && (
        <FormServicio servicio={editando === "nuevo" ? null : editando} operadores={operadores}
          onListo={() => { setEditando(null); cargar(); }} onCancelar={() => setEditando(null)} />
      )}

      {error && <p className="error">{error}</p>}
      <section className="tarjeta tabla-contenedor">
        {lista && (
          <div className="cifras">
            <div><strong>{lista.length}</strong><span>servicios</span></div>
            <div><strong>{activos}</strong><span>activos</span></div>
            <div><strong>{new Set(lista.map((s) => s.tienda.codigo)).size}</strong><span>tiendas</span></div>
          </div>
        )}
        {!lista ? <p className="nota suave">Cargando…</p> : lista.length === 0 ? <p className="nota suave">No hay servicios con este filtro.</p> : (
          <table className="tabla">
            <thead><tr><th>Tienda</th><th>Operador</th><th>Código</th><th>Enlace</th><th>Estado</th><th>Instalación</th><th>Fin de permanencia</th></tr></thead>
            <tbody>
              {lista.map((s) => (
                <tr key={s.id} onClick={() => puedeRegistrar && setEditando(s)}>
                  <td>{s.tienda.codigo} <span className={`estado-tienda ${s.tienda.estado}`}>{s.tienda.estado}</span><br /><span className="suave">{s.tienda.nombre}</span></td>
                  <td>{s.operador}</td>
                  <td className="mono">{s.idOperador}</td>
                  <td>{ENLACES[s.tipoEnlace]}</td>
                  <td>{ESTADOS_SERVICIO[s.estado]}</td>
                  <td>{fecha(s.fechaInstalacion)}</td>
                  <td>{fecha(s.finPermanencia)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}

function FormServicio({ servicio, operadores, onListo, onCancelar }) {
  const d = (v) => (v ? v.slice(0, 10) : "");
  const [f, setF] = useState({
    tienda: servicio?.tienda.codigo ?? "", operadorId: servicio?.operadorId ?? "", idOperador: servicio?.idOperador ?? "",
    tipoEnlace: servicio?.tipoEnlace ?? "principal", estado: servicio?.estado ?? "en_instalacion", motivo: servicio?.motivo ?? "",
    contrato: servicio?.contrato ?? "", fechaSolicitud: d(servicio?.fechaSolicitud), fechaInstalacion: d(servicio?.fechaInstalacion),
    finPermanencia: d(servicio?.finPermanencia), fechaCancelacion: d(servicio?.fechaCancelacion), observaciones: servicio?.observaciones ?? "",
  });
  const [error, setError] = useState("");
  const campo = (k) => ({ value: f[k], onChange: (e) => setF({ ...f, [k]: e.target.value }) });

  async function guardar(e) {
    e.preventDefault();
    setError("");
    try {
      const { tienda, ...resto } = f;
      if (servicio) await api(`/conectividad/servicios/${servicio.id}`, { metodo: "PUT", datos: vacio(resto) });
      else await api("/conectividad/servicios", { metodo: "POST", datos: vacio({ tienda, ...resto }) });
      onListo();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <form className="tarjeta formulario form-conectividad" onSubmit={guardar}>
      <h2>{servicio ? `Servicio ${servicio.idOperador} · tienda ${servicio.tienda.codigo}` : "Nuevo servicio"}</h2>
      <div className="fila">
        <label>Tienda<input {...campo("tienda")} disabled={Boolean(servicio)} required placeholder="Código de tienda" /></label>
        <label>Operador
          <select {...campo("operadorId")} required>
            <option value="">Seleccione…</option>
            {operadores.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
          </select>
        </label>
        <label>Código del servicio<input {...campo("idOperador")} required placeholder="El que asigna el operador" /></label>
      </div>
      <div className="fila">
        <label>Tipo de enlace<select {...campo("tipoEnlace")}>{Object.entries(ENLACES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Estado<select {...campo("estado")}>{Object.entries(ESTADOS_SERVICIO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Motivo<select {...campo("motivo")}><option value="">—</option>{Object.entries(MOTIVOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Contrato<input {...campo("contrato")} /></label>
      </div>
      <div className="fila">
        <label>Solicitud<input type="date" {...campo("fechaSolicitud")} /></label>
        <label>Instalación<input type="date" {...campo("fechaInstalacion")} /></label>
        <label>Fin de permanencia<input type="date" {...campo("finPermanencia")} /></label>
        {f.estado === "cancelado" && <label>Cancelación<input type="date" {...campo("fechaCancelacion")} /></label>}
      </div>
      <label>Observaciones<input {...campo("observaciones")} /></label>
      {error && <p className="error">{error}</p>}
      <div className="acciones">
        <button type="submit">Guardar</button>
        <button type="button" className="secundario" onClick={onCancelar}>Cancelar</button>
      </div>
    </form>
  );
}

// ---------- Casos ----------
function Casos({ puedeRegistrar }) {
  const [abiertos, setAbiertos] = useState(true);
  const [tienda, setTienda] = useState("");
  const [lista, setLista] = useState(null);
  const [disp, setDisp] = useState(null);
  const [error, setError] = useState("");
  const [editando, setEditando] = useState(null);

  function cargar(soloAbiertos = abiertos) {
    const q = new URLSearchParams({ ...(soloAbiertos && { abiertos: "si" }), ...(tienda.trim() && { tienda: tienda.trim() }) }).toString();
    setLista(null);
    api(`/conectividad/casos${q ? `?${q}` : ""}`).then(setLista).catch((err) => setError(err.message));
    api("/conectividad/disponibilidad").then(setDisp).catch(() => {});
  }
  useEffect(() => cargar(), []); // eslint-disable-line react-hooks/exhaustive-deps

  async function exportar() {
    try {
      await descargarExcel(`casos-conectividad-${new Date().toISOString().slice(0, 10)}.xlsx`, [{
        nombre: "Casos",
        columnas: [
          { titulo: "Ticket", ancho: 12, valor: (c) => c.ticket },
          { titulo: "Tipo", ancho: 12, valor: (c) => c.tipo },
          { titulo: "Tienda", ancho: 10, valor: (c) => c.tienda.codigo },
          { titulo: "Nombre", ancho: 26, valor: (c) => c.tienda.nombre },
          { titulo: "Regional", ancho: 9, valor: (c) => c.tienda.regional },
          { titulo: "Operador", ancho: 12, valor: (c) => c.servicio?.operador ?? "" },
          { titulo: "Código del servicio", ancho: 16, valor: (c) => c.servicio?.idOperador ?? "" },
          { titulo: "Falla", ancho: 14, valor: (c) => c.tipoFalla },
          { titulo: "Inicio de la falla", ancho: 16, valor: (c) => fechaHora(c.fechaApertura) },
          { titulo: "Restablecido", ancho: 16, valor: (c) => fechaHora(c.fechaCierre) },
          { titulo: "Minutos", ancho: 9, valor: (c) => c.minutos },
          { titulo: "Conmutó", ancho: 8, valor: (c) => (c.conmutacion == null ? "" : c.conmutacion ? "Sí" : "No") },
          { titulo: "Caso del operador", ancho: 14, valor: (c) => c.idCasoOperador },
          { titulo: "Estado", ancho: 22, valor: (c) => ESTADOS_CASO[c.estado] },
          { titulo: "Causa raíz", ancho: 18, valor: (c) => c.causaRaiz },
          { titulo: "Último avance", ancho: 34, valor: (c) => c.ultimoAvance },
          { titulo: "Horas sin avance", ancho: 10, valor: (c) => c.horasSinAvance ?? "" },
        ],
        filas: lista,
      }]);
    } catch (err) {
      setError(`No se pudo exportar: ${err.message}`);
    }
  }

  return (
    <>
      {disp && disp.operadores.length > 0 && (
        <section className="tarjeta">
          <h2>Disponibilidad de {disp.mes}</h2>
          <p className="suave">Meta del operador: {(disp.meta * 100).toFixed(1)} % del mes, es decir, hasta {disp.maxMinutos} minutos caído por servicio.</p>
          <table className="tabla compacta">
            <thead><tr><th>Operador</th><th>Servicios con falla</th><th>Incumplen la meta</th><th>Tiempo caído</th></tr></thead>
            <tbody>
              {disp.operadores.map((o) => (
                <tr key={o.operador}><td>{o.operador}</td><td>{o.serviciosConFalla}</td><td>{o.incumplen}</td><td>{duracion(o.minutosCaidos)}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <div className="acciones filtros-conectividad">
        <div className="opciones">
          <label className="opcion"><input type="radio" checked={abiertos} onChange={() => { setAbiertos(true); cargar(true); }} /> Abiertos</label>
          <label className="opcion"><input type="radio" checked={!abiertos} onChange={() => { setAbiertos(false); cargar(false); }} /> Todos</label>
        </div>
        <form className="buscador" onSubmit={(e) => { e.preventDefault(); cargar(); }}>
          <input value={tienda} onChange={(e) => setTienda(e.target.value)} placeholder="Código de tienda" />
          <button type="submit" className="secundario">Buscar</button>
        </form>
        <button type="button" className="secundario" onClick={exportar} disabled={!lista?.length}>Exportar a Excel</button>
        {puedeRegistrar && <button type="button" onClick={() => setEditando("nuevo")}>Nuevo caso</button>}
      </div>

      {editando && (
        <FormCaso caso={editando === "nuevo" ? null : editando}
          onListo={() => { setEditando(null); cargar(); }} onCancelar={() => setEditando(null)} />
      )}

      {error && <p className="error">{error}</p>}
      <section className="tarjeta tabla-contenedor">
        {!lista ? <p className="nota suave">Cargando…</p> : lista.length === 0 ? <p className="nota suave">No hay casos.</p> : (
          <table className="tabla">
            <thead><tr><th>Ticket</th><th>Tienda</th><th>Operador</th><th>Falla</th><th>Inicio</th><th>Duración</th><th>Estado</th><th>Último avance</th></tr></thead>
            <tbody>
              {lista.map((c) => (
                <tr key={c.id} onClick={() => puedeRegistrar && setEditando(c)}>
                  <td className="mono">{c.ticket}</td>
                  <td>{c.tienda.codigo}<br /><span className="suave">{c.tienda.nombre}</span></td>
                  <td>{c.servicio ? `${c.servicio.operador} · ${ENLACES[c.servicio.tipoEnlace]}` : "—"}</td>
                  <td>{c.tipoFalla ?? "—"}</td>
                  <td className="sin-corte">{fechaHora(c.fechaApertura)}</td>
                  <td className="sin-corte">{duracion(c.minutos)}</td>
                  <td>{ESTADOS_CASO[c.estado]}</td>
                  <td>
                    {c.ultimoAvance ?? <span className="suave">Sin avances</span>}
                    {c.horasSinAvance != null && (
                      <><br /><span className={c.horasSinAvance > HORAS_ALERTA ? "texto-alerta" : "suave"}>{c.horasSinAvance} h sin avance</span></>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}

function FormCaso({ caso, onListo, onCancelar }) {
  const [f, setF] = useState({
    ticket: caso?.ticket ?? "", tienda: caso?.tienda.codigo ?? "", tipo: caso?.tipo ?? "conectividad",
    servicioId: caso?.servicio?.id ?? "", tipoFalla: caso?.tipoFalla ?? "Sin servicio",
    fechaApertura: local(caso?.fechaApertura), fechaReporte: caso?.fechaReporte ? local(caso.fechaReporte) : "",
    fechaCierre: caso?.fechaCierre ? local(caso.fechaCierre) : "", conmutacion: caso?.conmutacion ?? false,
    idCasoOperador: caso?.idCasoOperador ?? "", estado: caso?.estado ?? "abierto", causaRaiz: caso?.causaRaiz ?? "",
    validadoTienda: caso?.validadoTienda ?? false, avance: "",
  });
  const [servicios, setServicios] = useState([]);
  const [error, setError] = useState("");
  const campo = (k) => ({ value: f[k], onChange: (e) => setF({ ...f, [k]: e.target.value }) });
  const marca = (k) => ({ checked: f[k], onChange: (e) => setF({ ...f, [k]: e.target.checked }) });

  // Los servicios de la tienda, para elegir cuál falló
  useEffect(() => {
    const codigo = f.tienda.trim();
    if (codigo.length < 4) return setServicios([]);
    const t = setTimeout(() => {
      api(`/conectividad/servicios?tienda=${encodeURIComponent(codigo)}`).then(setServicios).catch(() => setServicios([]));
    }, 300);
    return () => clearTimeout(t);
  }, [f.tienda]);

  async function guardar(e) {
    e.preventDefault();
    setError("");
    const iso = (v) => (v ? new Date(v).toISOString() : null);
    const datos = vacio({ ...f, fechaApertura: iso(f.fechaApertura), fechaReporte: iso(f.fechaReporte), fechaCierre: iso(f.fechaCierre) });
    // Si se escribe la hora de restablecimiento, el caso queda cerrado
    if (datos.fechaCierre && datos.estado !== "cerrado") datos.estado = "cerrado";
    try {
      if (caso) {
        const { ticket, tienda, ...resto } = datos;
        await api(`/conectividad/casos/${caso.id}`, { metodo: "PUT", datos: resto });
      } else await api("/conectividad/casos", { metodo: "POST", datos });
      onListo();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <form className="tarjeta formulario form-conectividad" onSubmit={guardar}>
      <h2>{caso ? `Caso ${caso.ticket} · tienda ${caso.tienda.codigo}` : "Nuevo caso"}</h2>
      <div className="fila">
        <label>Ticket<input {...campo("ticket")} disabled={Boolean(caso)} required placeholder="Ticket de la mesa de ayuda" /></label>
        <label>Tienda<input {...campo("tienda")} disabled={Boolean(caso)} required placeholder="Código de tienda" /></label>
        <label>Tipo<select {...campo("tipo")}><option value="conectividad">Conectividad</option><option value="mantenimiento">Mantenimiento</option></select></label>
      </div>
      <div className="fila">
        <label>Servicio que falló
          <select {...campo("servicioId")}>
            <option value="">—</option>
            {servicios.map((s) => <option key={s.id} value={s.id}>{s.operador} · {s.idOperador} · {ENLACES[s.tipoEnlace]}</option>)}
          </select>
        </label>
        <label>Falla<select {...campo("tipoFalla")}>{FALLAS.map((x) => <option key={x}>{x}</option>)}</select></label>
        <label>Caso del operador<input {...campo("idCasoOperador")} /></label>
      </div>
      <div className="fila">
        <label>Inicio de la falla<input type="datetime-local" {...campo("fechaApertura")} max={local()} required /></label>
        <label>Reporte al operador<input type="datetime-local" {...campo("fechaReporte")} max={local()} /></label>
        <label>Restablecido<input type="datetime-local" {...campo("fechaCierre")} max={local()} /></label>
      </div>
      <div className="fila">
        <label>Estado<select {...campo("estado")}>{Object.entries(ESTADOS_CASO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Causa raíz<input {...campo("causaRaiz")} /></label>
        <label className="opcion"><input type="checkbox" {...marca("conmutacion")} /> Conmutó al canal de respaldo</label>
        <label className="opcion"><input type="checkbox" {...marca("validadoTienda")} /> La tienda confirmó el servicio</label>
      </div>
      <label>{caso ? "Nuevo avance" : "Primer avance"}<input {...campo("avance")} placeholder={caso?.ultimoAvance ?? "Qué dijo el operador"} /></label>
      {error && <p className="error">{error}</p>}
      <div className="acciones">
        <button type="submit">Guardar</button>
        <button type="button" className="secundario" onClick={onCancelar}>Cancelar</button>
      </div>
    </form>
  );
}
