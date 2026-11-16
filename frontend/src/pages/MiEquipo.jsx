import { Fragment, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import { fecha } from "../formato.js";
import Encabezado from "../components/Encabezado.jsx";
import Ayuda from "../components/Ayuda.jsx";

const VACIO = { nombre: "", correo: "", cargo: "", celular: "", rol: "analista", regionales: [], zonaId: "", inicioTemporal: "", finTemporal: "" };
const ROL = { subgerencia: "Subgerencia", coordinador: "Coordinador", analista: "Analista", gestor: "Gestor", colaboracion_ti: "Colaboración TI" };
// Secciones de la tabla, en este orden
const GRUPOS = [
  { id: "subgerencia", titulo: "Subgerentes" },
  { id: "coordinador", titulo: "Coordinadores" },
  { id: "analista", titulo: "Analistas" },
  { id: "aprendiz", titulo: "Aprendices" },
  { id: "gestor", titulo: "Gestores" },
  { id: "colaboracion_ti", titulo: "Colaboración TI" },
];
const grupoDe = (u) => (u.rol === "analista" && /^Aprendiz/i.test(u.cargo) ? "aprendiz" : u.rol);
// Dónde trabaja la persona: zona (subgerencia), regionales o nacional (gestores y colaboración TI)
const ubicacionTexto = (u) => (u.nacional ? "Nacional" : u.zona ?? u.regionales.join(", "));

// Aprendiz: contrato con fecha de fin. (E) = encargo: 6 meses de período de prueba.
function tipoTemporal(cargo) {
  if (/^Aprendiz/i.test(cargo)) return "aprendiz";
  if (/\(E\)/.test(cargo)) return "encargo";
  return null;
}
// Fecha sin hora (aaaa-mm-dd...) → dd/mm/aaaa, sin correrla por la zona horaria
const dia = (valor) => valor.slice(0, 10).split("-").reverse().join("/");
const hoy = () => new Date().toLocaleDateString("en-CA");
// aaaa-mm-dd + 6 meses (el período de prueba del encargo)
function seisMeses(inicio) {
  if (!inicio) return "";
  const d = new Date(`${inicio}T00:00:00`);
  d.setMonth(d.getMonth() + 6);
  return d.toLocaleDateString("en-CA");
}
// ¿Ya terminó el encargo o el contrato? La fecha de fin es el último día: termina a las 0 horas del día siguiente
const terminado = (u) => u.finTemporal && u.finTemporal.slice(0, 10) < hoy();

// Fecha de mañana en formato del calendario (aaaa-mm-dd): no se puede elegir hoy ni días pasados
function manana() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toLocaleDateString("en-CA");
}

// Íconos de las acciones (trazo fino, como la campana y Salir)
const ICONOS = {
  pausar: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M10 9v6M14 9v6" />
    </>
  ),
  reactivar: (
    <>
      <path d="M3 12a9 9 0 1 0 3-6.7" />
      <path d="M3 4v5h5" />
    </>
  ),
  llave: (
    <>
      <circle cx="8" cy="15" r="4" />
      <path d="M10.8 12.2 20 3M16 7l3 3M18 5l2 2" />
    </>
  ),
  editar: (
    <>
      <path d="M4 20h4L19 9l-4-4L4 16v4z" />
      <path d="M13.5 6.5l4 4" />
    </>
  ),
  inactivar: (
    <>
      <circle cx="9" cy="8" r="4" />
      <path d="M2 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 3 .8" />
      <path d="M17 15l5 5M22 15l-5 5" />
    </>
  ),
};

// Botón con solo ícono: el texto sale en una etiqueta al pasar el mouse (y lo leen los lectores de pantalla)
function BotonIcono({ icono, texto, peligro, onClick }) {
  return (
    <button type="button" className={`boton-icono${peligro ? " peligro" : ""}`} onClick={onClick} aria-label={texto} data-texto={texto}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {ICONOS[icono]}
      </svg>
    </button>
  );
}

function Estado({ u }) {
  if (u.inactivoDefinitivoEn) return <span className="estado estado-retirado">Inactivo definitivamente</span>;
  if (!u.activo) return <span className="estado estado-retirado">Inactivo temporalmente</span>;
  if (u.suspendidoHasta && new Date(u.suspendidoHasta) > new Date()) {
    return <span className="estado estado-en_reparacion">Regresa el {fecha(u.suspendidoHasta)}</span>;
  }
  return <span className="estado estado-asignado">Activo</span>;
}

export default function MiEquipo() {
  const [equipo, setEquipo] = useState(null);
  const [opciones, setOpciones] = useState({ roles: [], cargos: {}, ubicacion: {}, regionales: [], zonas: [], apruebaEncargos: false });
  const [abiertos, setAbiertos] = useState([]); // secciones abiertas en la tabla
  const [editando, setEditando] = useState(null); // la persona que se está editando, o null para agregar
  const [nuevo, setNuevo] = useState(VACIO);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [suspendiendo, setSuspendiendo] = useState(null); // id de la fila que se está suspendiendo
  const [hasta, setHasta] = useState("");
  const [noAprobado, setNoAprobado] = useState(null); // { id, destino: "rol|cargo" o "sale" } de un encargo que no pasó

  function cargar() {
    api("/equipo").then(setEquipo).catch((err) => setError(err.message));
  }
  useEffect(() => {
    cargar();
    api("/equipo/opciones").then(setOpciones).catch((err) => setError(err.message));
  }, []);

  // Corre una acción, muestra su resultado y recarga la lista
  async function hacer(accion) {
    setError("");
    setAviso("");
    try {
      setAviso(await accion());
      cargar();
    } catch (err) {
      setError(err.message);
    }
  }

  async function guardar(e) {
    e.preventDefault();
    setGuardando(true);
    await hacer(async () => {
      if (editando) {
        const r = await api(`/equipo/${editando.id}`, { metodo: "PATCH", datos: nuevo });
        cancelarEdicion();
        return r.mensaje;
      }
      const r = await api("/equipo", { metodo: "POST", datos: nuevo });
      setNuevo(VACIO);
      return `${r.usuario.nombre} fue agregado. Contraseña temporal: ${r.passwordTemporal}. Compártela por un medio seguro; la cambiará al entrar.`;
    });
    setGuardando(false);
  }

  // Lleva los datos de la persona al formulario de arriba
  function editar(u) {
    setError("");
    setAviso("");
    setEditando(u);
    setNuevo({
      nombre: u.nombre, correo: u.correo, cargo: u.cargo, celular: u.celular ?? "", rol: u.rol,
      regionales: u.regionales,
      zonaId: u.zonaId ?? "",
      inicioTemporal: u.inicioTemporal ? u.inicioTemporal.slice(0, 10) : "",
      finTemporal: u.finTemporal ? u.finTemporal.slice(0, 10) : "",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function cancelarEdicion() {
    setEditando(null);
    setNuevo(VACIO);
  }

  const suspender = (u) => hacer(async () => {
    const r = await api(`/equipo/${u.id}/suspender`, { metodo: "POST", datos: { hasta } });
    setSuspendiendo(null);
    setHasta("");
    return r.mensaje;
  });
  const inactivarDefinitivo = (u) => {
    if (!window.confirm(`¿${u.nombre} ya no es parte de la compañía? Quedará inactivo definitivamente: no podrá entrar a ITOM ni recibirá el informe diario de POS.`)) return;
    hacer(async () => (await api(`/equipo/${u.id}/inactivar-definitivo`, { metodo: "POST" })).mensaje);
  };
  const reactivar = (u) => hacer(async () => (await api(`/equipo/${u.id}/reactivar`, { metodo: "POST" })).mensaje);
  const restablecer = (u) => hacer(async () => {
    const r = await api(`/equipo/${u.id}/restablecer`, { metodo: "POST" });
    return `Contraseña restablecida para ${r.correo}: ${r.passwordTemporal}`;
  });

  const cambiar = (campo) => (e) => setNuevo({ ...nuevo, [campo]: e.target.value });
  // Al cambiar el rol cambia la lista de cargos
  // Analistas y aprendices tienen una sola regional: si tenía varias, se deja la primera
  const cambiarRol = (e) => setNuevo({
    ...nuevo, rol: e.target.value, cargo: "", inicioTemporal: "", finTemporal: "",
    regionales: e.target.value === "analista" ? nuevo.regionales.slice(0, 1) : nuevo.regionales,
  });
  // Un encargo empieza hoy y dura 6 meses (las dos fechas se pueden cambiar)
  const cambiarCargo = (e) => {
    const cargo = e.target.value;
    const encargo = tipoTemporal(cargo) === "encargo";
    setNuevo({
      ...nuevo, cargo, inicioTemporal: encargo ? hoy() : "", finTemporal: encargo ? seisMeses(hoy()) : "",
    });
  };
  const cambiarInicio = (e) => setNuevo({ ...nuevo, inicioTemporal: e.target.value, finTemporal: seisMeses(e.target.value) });

  // Fin del período de prueba. Aprobar quita la (E). No aprobar pregunta: ¿sigue con otro cargo o sale de la compañía?
  const aprobarEncargo = (u) => hacer(async () => (await api(`/equipo/${u.id}/encargo`, { metodo: "POST", datos: { aprobado: true } })).mensaje);
  const abrirNoAprobado = (u) => setNoAprobado({
    id: u.id,
    // Si ITOM sabe qué cargo tenía antes, lo sugiere
    destino: u.cargoAnterior && u.rolAnterior ? `${u.rolAnterior}|${u.cargoAnterior}` : "",
  });
  const confirmarNoAprobado = (u) => {
    const { destino } = noAprobado;
    if (destino === "sale" && !window.confirm(`${u.nombre} sale de la compañía: quedará inactivo definitivamente. ¿Continuar?`)) return;
    const [rol, cargo] = destino.split("|");
    hacer(async () => {
      const r = await api(`/equipo/${u.id}/encargo`, { metodo: "POST", datos: destino === "sale" ? { aprobado: false, sale: true } : { aprobado: false, rol, cargo } });
      setNoAprobado(null);
      return r.mensaje;
    });
  };
  // Cargos a los que puede volver: los de planta de los roles que manejo (sin encargos)
  const cargosDePlanta = opciones.roles.flatMap((r) => (opciones.cargos[r] ?? [])
    .filter((c) => tipoTemporal(c) !== "encargo")
    .map((c) => ({ valor: `${r}|${c}`, texto: c })));
  // Cargos del rol elegido; al editar, también el que ya tenía si no está en la lista
  const cargos = opciones.cargos[nuevo.rol] ?? [];
  const listaCargos = editando && nuevo.cargo && !cargos.includes(nuevo.cargo) ? [nuevo.cargo, ...cargos] : cargos;
  const temporal = tipoTemporal(nuevo.cargo);
  const unaRegional = nuevo.rol === "analista";
  const ubicacion = opciones.ubicacion?.[nuevo.rol] ?? "regionales";
  // La tabla va por secciones de cargo; cada una se abre con un clic
  const grupos = GRUPOS
    .map((g) => {
      const personas = (equipo ?? []).filter((u) => grupoDe(u) === g.id);
      return { ...g, personas, porDecidir: personas.filter((u) => terminado(u) && tipoTemporal(u.cargo) === "encargo").length };
    })
    .filter((g) => g.personas.length > 0);
  const alternarGrupo = (id) => setAbiertos(abiertos.includes(id) ? abiertos.filter((x) => x !== id) : [...abiertos, id]);
  // Analistas y aprendices pertenecen a una sola regional: marcar otra reemplaza la anterior
  const marcarRegional = (abreviacion) => setNuevo({
    ...nuevo,
    regionales: nuevo.regionales.includes(abreviacion)
      ? nuevo.regionales.filter((r) => r !== abreviacion)
      : unaRegional ? [abreviacion] : [...nuevo.regionales, abreviacion],
  });
  const suspendido = (u) => !u.activo || (u.suspendidoHasta && new Date(u.suspendidoHasta) > new Date());

  // Una persona en la tabla
  const fila = (u) => (
    <tr key={u.id} className={suspendido(u) ? "inactivo" : terminado(u) && tipoTemporal(u.cargo) === "encargo" ? "por-decidir" : ""}>
      <td className="sin-corte">{u.nombre}</td>
      <td>
        {u.cargo}
        {u.finTemporal && !terminado(u) && <span className="suave bloque">hasta {dia(u.finTemporal)}</span>}
        {terminado(u) && tipoTemporal(u.cargo) === "aprendiz" && (
          <span className="suave bloque">Contrato terminó el {dia(u.finTemporal)}</span>
        )}
        {terminado(u) && tipoTemporal(u.cargo) === "encargo" && (
          <>
            <span className="estado estado-en_reparacion bloque-estado">Período de prueba terminado</span>
            {opciones.apruebaEncargos && noAprobado?.id !== u.id && (
              <span className="decidir-encargo">
                <button type="button" className="pequeno" onClick={() => aprobarEncargo(u)}>Aprobar</button>
                <button type="button" className="secundario pequeno" onClick={() => abrirNoAprobado(u)}>No aprobar</button>
              </span>
            )}
            {noAprobado?.id === u.id && (
              <span className="no-aprobado">
                <label>¿Qué pasa con {u.nombre}?
                  <select value={noAprobado.destino} onChange={(e) => setNoAprobado({ ...noAprobado, destino: e.target.value })}>
                    <option value="">Elige…</option>
                    <optgroup label="Sigue en la compañía como">
                      {cargosDePlanta.map((c) => <option key={c.valor} value={c.valor}>{c.texto}</option>)}
                    </optgroup>
                    <option value="sale">Sale de la compañía (inactivar)</option>
                  </select>
                </label>
                <span className="decidir-encargo">
                  <button type="button" className="pequeno" disabled={!noAprobado.destino} onClick={() => confirmarNoAprobado(u)}>Confirmar</button>
                  <button type="button" className="secundario pequeno" onClick={() => setNoAprobado(null)}>Cancelar</button>
                </span>
              </span>
            )}
          </>
        )}
      </td>
      <td>{u.correo}</td>
      <td>{u.celular || "—"}</td>
      <td className="sin-corte">{ubicacionTexto(u)}</td>
      <td><Estado u={u} /></td>
      <td className="celda-acciones">
        <div className="acciones-fila">
        {suspendiendo === u.id ? (
          <>
            <label className="regreso">
              Regresa el (opcional)
              <input type="date" min={manana()} value={hasta} onChange={(e) => setHasta(e.target.value)} />
            </label>
            <button className="pequeno" onClick={() => suspender(u)}>Confirmar</button>
            <button className="secundario pequeno" onClick={() => { setSuspendiendo(null); setHasta(""); }}>Cancelar</button>
          </>
        ) : u.inactivoDefinitivoEn ? (
          <BotonIcono icono="reactivar" texto="Reactivar" onClick={() => reactivar(u)} />
        ) : (
          <>
            {suspendido(u)
              ? <BotonIcono icono="reactivar" texto="Reactivar" onClick={() => reactivar(u)} />
              : <BotonIcono icono="pausar" texto="Inactivar temporalmente" onClick={() => setSuspendiendo(u.id)} />}
            <BotonIcono icono="editar" texto="Editar" onClick={() => editar(u)} />
            <BotonIcono icono="llave" texto="Restablecer contraseña" onClick={() => restablecer(u)} />
            <BotonIcono icono="inactivar" texto="Inactivar definitivamente" peligro onClick={() => inactivarDefinitivo(u)} />
          </>
        )}
        </div>
      </td>
    </tr>
  );

  return (
    <>
      <Encabezado />
      <main className="contenido ancho">
        <Link to="/administracion" className="volver">← Administración</Link>
        <h1 className="con-ayuda">Mi equipo
          <Ayuda texto={'Agrega personas y corrige sus datos. Usa "Inactivar temporalmente" en vacaciones o licencias (siguen recibiendo el informe diario de POS) e "Inactivar definitivamente" cuando ya no son parte de la compañía.'} />
        </h1>

        <form className="tarjeta formulario formulario-ancho" onSubmit={guardar}>
          <h2>{editando ? `Editar a ${editando.nombre}` : "Agregar persona"}</h2>
          <div className="fila">
            <label>Nombre<input required maxLength={120} value={nuevo.nombre} onChange={cambiar("nombre")} /></label>
            <label>Correo<input type="email" required maxLength={120} value={nuevo.correo} onChange={cambiar("correo")} /></label>
            <label>Celular<input type="tel" maxLength={20} value={nuevo.celular} onChange={cambiar("celular")} /></label>
          </div>
          <div className="fila">
            {opciones.roles.length > 1 && (
              <label>Rol
                <select value={nuevo.rol} onChange={cambiarRol}>
                  {opciones.roles.map((r) => <option key={r} value={r}>{ROL[r]}</option>)}
                </select>
              </label>
            )}
            <label>Cargo
              <select required value={nuevo.cargo} onChange={cambiarCargo}>
                <option value="">Elige el cargo</option>
                {listaCargos.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            {ubicacion === "zona" && (
              <label>Zona
                <select required value={nuevo.zonaId} onChange={cambiar("zonaId")}>
                  <option value="">Elige la zona</option>
                  {opciones.zonas.map((z) => <option key={z.id} value={z.id}>{z.nombre}</option>)}
                </select>
              </label>
            )}
            {temporal === "encargo" && (
              <label>Inicio del encargo
                <input type="date" required value={nuevo.inicioTemporal} onChange={cambiarInicio} />
              </label>
            )}
            {temporal && (
              <label>{temporal === "aprendiz" ? "Último día del contrato" : "Último día del período de prueba"}
                <input type="date" required min={temporal === "aprendiz" ? manana() : nuevo.inicioTemporal} value={nuevo.finTemporal} onChange={cambiar("finTemporal")} />
              </label>
            )}
          </div>
          {ubicacion === "nacional" && <p className="nota suave">{ROL[nuevo.rol]}: nacional, ve todas las regionales.</p>}
          {ubicacion === "regionales" && (
            <fieldset className="regionales">
              <legend>{unaRegional ? "Regional" : "Regionales"}</legend>
              {opciones.regionales.map((r) => (
                <label key={r} className="casilla">
                  <input type="checkbox" checked={nuevo.regionales.includes(r)} onChange={() => marcarRegional(r)} /> {r}
                </label>
              ))}
            </fieldset>
          )}
          <div className="acciones-formulario">
            <button disabled={guardando}>{guardando ? "Guardando..." : editando ? "Guardar cambios" : "Agregar"}</button>
            {editando && <button type="button" className="secundario" onClick={cancelarEdicion}>Cancelar</button>}
          </div>
        </form>

        {error && <p className="error">{error}</p>}
        {aviso && <p className="ok">{aviso}</p>}

        <section className="tarjeta tabla-contenedor">
          {!equipo ? (
            <p className="nota suave">Cargando…</p>
          ) : equipo.length === 0 ? (
            <p className="nota suave">Aún no hay personas en tu equipo.</p>
          ) : (
            <table className="tabla fija">
              <thead>
                  <tr><th>Nombre</th><th>Cargo</th><th>Correo</th><th>Celular</th><th>Ubicación</th><th>Estado</th><th></th></tr>
              </thead>
              <tbody>
                {grupos.map((g) => {
                  const abierto = abiertos.includes(g.id) || grupos.length === 1;
                  return (
                    <Fragment key={g.id}>
                      {grupos.length > 1 && (
                        <tr className="grupo">
                          <td colSpan={7}>
                            <button type="button" className="enlace grupo-boton" onClick={() => alternarGrupo(g.id)} aria-expanded={abierto}>
                              <span className="grupo-flecha">{abierto ? "▾" : "▸"}</span> {g.titulo}
                              <span className="grupo-cuenta">{g.personas.length}</span>
                              {g.porDecidir > 0 && <span className="estado estado-en_reparacion">{g.porDecidir} por decidir</span>}
                            </button>
                          </td>
                        </tr>
                      )}
                      {abierto && g.personas.map(fila)}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
      </main>
    </>
  );
}