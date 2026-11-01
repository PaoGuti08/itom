import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import { fecha } from "../formato.js";
import Encabezado from "../components/Encabezado.jsx";

const VACIO = { nombre: "", correo: "", cargo: "", rol: "analista", regionales: [] };
const ROL = { coordinador: "Coordinador", analista: "Analista" };

// Fecha de mañana en formato del calendario (aaaa-mm-dd): no se puede elegir hoy ni días pasados
function manana() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toLocaleDateString("en-CA");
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
  const [opciones, setOpciones] = useState({ roles: [], regionales: [] });
  const [nuevo, setNuevo] = useState(VACIO);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [suspendiendo, setSuspendiendo] = useState(null); // id de la fila que se está suspendiendo
  const [hasta, setHasta] = useState("");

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

  async function agregar(e) {
    e.preventDefault();
    setGuardando(true);
    await hacer(async () => {
      const r = await api("/equipo", { metodo: "POST", datos: nuevo });
      setNuevo(VACIO);
      return `${r.usuario.nombre} fue agregado. Contraseña temporal: ${r.passwordTemporal}. Compártela por un medio seguro; la cambiará al entrar.`;
    });
    setGuardando(false);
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
  const marcarRegional = (abreviacion) => setNuevo({
    ...nuevo,
    regionales: nuevo.regionales.includes(abreviacion)
      ? nuevo.regionales.filter((r) => r !== abreviacion)
      : [...nuevo.regionales, abreviacion],
  });
  const suspendido = (u) => !u.activo || (u.suspendidoHasta && new Date(u.suspendidoHasta) > new Date());

  return (
    <>
      <Encabezado />
      <main className="contenido">
        <Link to="/usuarios" className="volver">← Usuarios</Link>
        <h1>Mi equipo</h1>
        <p className="suave">
          Agrega personas nuevas e inactiva o reactiva el acceso de tu equipo. Usa "Inactivar temporalmente" en vacaciones o
          licencias (siguen recibiendo el informe diario de POS) e "Inactivar definitivamente" cuando ya no son parte de la compañía.
        </p>

        <form className="tarjeta formulario" onSubmit={agregar}>
          <h2>Agregar persona</h2>
          <div className="fila">
            <label>Nombre<input required maxLength={120} value={nuevo.nombre} onChange={cambiar("nombre")} /></label>
            <label>Correo<input type="email" required maxLength={120} value={nuevo.correo} onChange={cambiar("correo")} /></label>
            <label>Cargo<input required maxLength={80} value={nuevo.cargo} onChange={cambiar("cargo")} /></label>
            {opciones.roles.length > 1 && (
              <label>Rol
                <select value={nuevo.rol} onChange={cambiar("rol")}>
                  {opciones.roles.map((r) => <option key={r} value={r}>{ROL[r]}</option>)}
                </select>
              </label>
            )}
          </div>
          <fieldset className="regionales">
            <legend>Regionales</legend>
            {opciones.regionales.map((r) => (
              <label key={r} className="casilla">
                <input type="checkbox" checked={nuevo.regionales.includes(r)} onChange={() => marcarRegional(r)} /> {r}
              </label>
            ))}
          </fieldset>
          <button disabled={guardando}>{guardando ? "Agregando..." : "Agregar"}</button>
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
                <tr><th>Nombre</th><th>Correo</th><th>Rol</th><th>Regionales</th><th>Estado</th><th></th></tr>
              </thead>
              <tbody>
                {equipo.map((u) => (
                  <tr key={u.id} className={suspendido(u) ? "inactivo" : ""}>
                    <td>{u.nombre}</td>
                    <td>{u.correo}</td>
                    <td>{ROL[u.rol]}</td>
                    <td>{u.regionales.join(", ")}</td>
                    <td><Estado u={u} /></td>
                    <td>
                      <div className="acciones">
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
                        <button className="secundario pequeno" onClick={() => reactivar(u)}>Reactivar</button>
                      ) : (
                        <>
                          {suspendido(u)
                            ? <button className="secundario pequeno" onClick={() => reactivar(u)}>Reactivar</button>
                            : <button className="secundario pequeno" onClick={() => setSuspendiendo(u.id)}>Inactivar temporalmente</button>}
                          <button className="secundario pequeno" onClick={() => restablecer(u)}>Restablecer contraseña</button>
                          <button className="secundario pequeno" onClick={() => inactivarDefinitivo(u)}>Inactivar definitivamente</button>
                        </>
                      )}
                      </div>
                    </td>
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