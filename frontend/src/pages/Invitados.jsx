import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import { fecha } from "../formato.js";
import Encabezado from "../components/Encabezado.jsx";

const VACIO = { nombre: "", correo: "", cargo: "" };

// Lista de invitados autorizados (solo subgerencia y el administrador)
export default function Invitados() {
  const [invitados, setInvitados] = useState(null);
  const [nuevo, setNuevo] = useState(VACIO);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [guardando, setGuardando] = useState(false);

  function cargar() {
    api("/invitados").then(setInvitados).catch((err) => setError(err.message));
  }
  useEffect(cargar, []);

  async function agregar(e) {
    e.preventDefault();
    setError("");
    setAviso("");
    setGuardando(true);
    try {
      await api("/invitados", { metodo: "POST", datos: nuevo });
      setAviso(`${nuevo.nombre} ya puede entrar con su correo.`);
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

  const cambiar = (campo) => (e) => setNuevo({ ...nuevo, [campo]: e.target.value });

  return (
    <>
      <Encabezado />
      <main className="contenido">
        <Link to="/administracion" className="volver">← Administración</Link>
        <h1>Invitados</h1>
        <p className="suave">Solo las personas de esta lista pueden entrar como invitados. Entran sin contraseña, con un código que les llega al correo.</p>

        <form className="tarjeta formulario" onSubmit={agregar}>
          <h2>Agregar invitado</h2>
          <div className="fila">
            <label>Nombre<input required maxLength={120} value={nuevo.nombre} onChange={cambiar("nombre")} /></label>
            <label>Correo<input type="email" required maxLength={120} value={nuevo.correo} onChange={cambiar("correo")} /></label>
            <label>Cargo<input required maxLength={80} value={nuevo.cargo} onChange={cambiar("cargo")} /></label>
          </div>
          {error && <p className="error">{error}</p>}
          {aviso && <p className="ok">{aviso}</p>}
          <button disabled={guardando}>{guardando ? "Agregando..." : "Agregar"}</button>
        </form>

        <section className="tarjeta tabla-contenedor">
          {!invitados ? (
            <p className="nota suave">Cargando…</p>
          ) : invitados.length === 0 ? (
            <p className="nota suave">Aún no hay invitados.</p>
          ) : (
            <table className="tabla fija">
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
                    <td>
                      <button className="secundario pequeno" onClick={() => cambiarActivo(i)}>
                        {i.activo ? "Quitar acceso" : "Dar acceso"}
                      </button>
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