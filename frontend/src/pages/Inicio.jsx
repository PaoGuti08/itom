import { Link } from "react-router-dom";
import Encabezado from "../components/Encabezado.jsx";
import { useSesion } from "../sesion.jsx";
import robot from "../assets/robot-completo.png";

export default function Inicio() {
  const { usuario } = useSesion();
  const nombre = usuario.nombre.split(" ")[0];

  return (
    <>
      <Encabezado />
      <main className="contenido">
        <section className="bienvenida">
          <img src={robot} alt="Robot de ITOM" />
          <div>
            <h1>Hola, {nombre}</h1>
            <p className="suave">¿Qué quieres hacer hoy?</p>
          </div>
        </section>
        <section className="modulos">
          <Link to="/activos" className="tarjeta modulo">
            <h2>Consultar activo</h2>
            <p className="suave">Busca un equipo por serial, IMEI, activo fijo, responsable o tienda.</p>
          </Link>
        </section>
      </main>
    </>
  );
}