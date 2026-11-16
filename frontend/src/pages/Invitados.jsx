import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import { fecha } from "../formato.js";
import Encabezado from "../components/Encabezado.jsx";
import Ayuda from "../components/Ayuda.jsx";
import BotonIcono from "../components/BotonIcono.jsx";

const VACIO = { nombre: "", correo: "", cargo: "" };
// "Gerente De Operaciones • Sistemas" → "Gerente De Operaciones"

// Lista de invitados autorizados (solo subgerencia y el administrador)
export default function Invitados() {
  const [invitados, setInvitados] = useState(null);
  const [nuevo, setNuevo] = useState(VACIO);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [cargos, setCargos] = useState([]);
  const [editando, setEditando] = useState(null); // el invitado que se está editando, o null para agregar

  function cargar() {
    api("/invitados").then(setInvitados).catch((err) => setError(err.message));
  }
  useEffect(() => {
    cargar();
    api("/invitados/cargos").then(setCargos).catch((err) => setError(err.message));
  }, []);

  async function guardar(e) {
    e.preventDefault();
    setError("");
    setAviso("");
    setGuardando(true);
    try {
      if (editando) {
        await api(`/invitados/${editando.id}`, { metodo: "PATCH", datos: nuevo });
        setAviso(`Se guardaron los cambios de ${nuevo.nombre}.`);
        setEditando(null);
      } else {
        await api("/invitados", { metodo: "POST", datos: nuevo });
        setAviso(`${nuevo.nombre} ya puede entrar con su correo.`);
      }
      setNuevo(VACIO);
      cargar();
    } catch (err) {
      setError(err.message);
    } finally {
      setGuardando(false);
    }
  }

  async function cambiarActivo(i) {
    setError("");
    setAviso("");
    try {
      await api(`/invitados/${i.id}`, { metodo: "PATCH", datos: { activo: !i.activo } });
      cargar();
    } catch (err) {
      setError(err.message);
    }
  }

  function editar(i) {
    setError("");
    setAviso("");
    setEditando(i);
    setNuevo({ nombre: i.nombre, correo: i.correo, cargo: i.cargo });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function cancelarEdicion() {
    setEditando(null);
    setNuevo(VACIO);
  }

  const cambiar = (campo) => (e) => setNuevo({ ...nuevo, [campo]: e.target.value });
  // Al editar, también el cargo que ya tenía si no está en la lista
  const listaCargos = editando && nuevo.cargo && !cargos.includes(nuevo.cargo) ? [nuevo.cargo, ...cargos] : cargos;

  return (
    <>
      <Encabezado />
      <main className="contenido ancho">
        <Link to="/administracion" className="volver">← Administración</Link>
        <h1 className="con-ayuda">Invitados
          <Ayuda texto="Solo las personas de esta lista pueden entrar como invitados. Entran sin contraseña, con un código que les llega al correo." />
        </h1>

        <form className="tarjeta formulario" onSubmit={guardar}>
          <h2>{editando ? `Editar a ${editando.nombre}` : "Agregar invitado"}</h2>
          <div className="fila">
            <label>Nombre<input required maxLength={120} value={nuevo.nombre} onChange={cambiar("nombre")} /></label>
            <label>Correo<input type="email" required maxLength={120} value={nuevo.correo} onChange={cambiar("correo")} /></label>
            <label>Cargo
              <select required value={nuevo.cargo} onChange={cambiar("cargo")}>
                <option value="">Elige el cargo</option>
                {listaCargos.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
          </div>
          {error && <p className="error">{error}</p>}
          {aviso && <p className="ok">{aviso}</p>}
          <div className="acciones-formulario">
            <button disabled={guardando}>{guardando ? "Guardando..." : editando ? "Guardar cambios" : "Agregar"}</button>
            {editando && <button type="button" className="secundario" onClick={cancelarEdicion}>Cancelar</button>}
          </div>
        </form>

        <section className="tarjeta tabla-contenedor">
          {!invitados ? (
            <p className="nota suave">Cargando…</p>
          ) : invitados.length === 0 ? (
            <p className="nota suave">Aún no hay invitados.</p>
          ) : (
            <table className="tabla fija una-linea">
              <thead>
                <tr><th>Nombre</th><th>Correo</th><th>Cargo</th><th>Ingresos</th><th>Último ingreso</th><th>Estado</th><th></th></tr>
              </thead>
              <tbody>
                {invitados.map((i) => (
                  <tr key={i.id} className={i.activo ? "" : "inactivo"}>
                    <td>{i.nombre}</td>
                    <td>{i.correo}</td>
                    <td>{i.cargo}</td>
                    <td>{i.ingresos}</td>
                    <td>{i.ultimoIngreso ? fecha(i.ultimoIngreso) : "—"}</td>
                    <td>{i.activo ? <span className="estado estado-asignado">Activo</span> : <span className="estado estado-retirado">Sin acceso</span>}</td>
                    <td className="celda-acciones">
                      <div className="acciones-fila">
                      <BotonIcono icono="editar" texto="Editar" onClick={() => editar(i)} />
                      {i.activo
                        ? <BotonIcono icono="quitarAcceso" texto="Quitar acceso" peligro onClick={() => cambiarActivo(i)} />
                        : <BotonIcono icono="darAcceso" texto="Dar acceso" onClick={() => cambiarActivo(i)} />}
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