import { Link } from "react-router-dom";
import Encabezado from "../components/Encabezado.jsx";
import { useSesion } from "../sesion.jsx";

export default function Usuarios() {
  const { usuario } = useSesion();
  const veEquipo = ["subgerencia", "coordinador"].includes(usuario.rol) || usuario.esAdmin;
  const veInvitados = usuario.rol === "subgerencia" || usuario.esAdmin;

  return (
    <>
      <Encabezado />
      <main className="contenido">
        <Link to="/" className="volver">← Inicio</Link>
        <h1>Usuarios</h1>
        <section className="modulos">
          {veEquipo && (
            <Link to="/equipo" className="tarjeta modulo">
              <h2>Mi equipo</h2>
              <p className="suave">Agrega personas y suspende o reactiva su acceso, por ejemplo en vacaciones.</p>
            </Link>
          )}
          {veInvitados && (
            <Link to="/invitados" className="tarjeta modulo">
              <h2>Invitados</h2>
              <p className="suave">Autoriza quién puede entrar como invitado y mira cuántas veces ha entrado.</p>
            </Link>
          )}
          {!veEquipo && !veInvitados && <p className="suave">No tienes opciones de usuarios.</p>}
        </section>
      </main>
    </>
  );
}