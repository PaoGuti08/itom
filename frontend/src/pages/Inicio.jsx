import { Link } from "react-router-dom";
import Encabezado from "../components/Encabezado.jsx";
import { useSesion } from "../sesion.jsx";
import robot from "../assets/robot-completo.png";
import { ROLES_REGISTRO } from "../formato.js";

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
          {ROLES_REGISTRO.includes(usuario.rol) && (
            <Link to="/activos/nuevo" className="tarjeta modulo">
              <h2>Registrar entrada</h2>
              <p className="suave">Registra un equipo comprado por caja menor que llega al CEDI o directo a una tienda.</p>
            </Link>
          )}
          <Link to="/despachos" className="tarjeta modulo">
            <h2>Despachos</h2>
            <p className="suave">
              {usuario.rol === "gestor"
                ? "Importa los equipos despachados a las regionales y sigue su recepción."
                : "Consulta los equipos en camino y confirma su recepción."}
            </p>
          </Link>
        </section>
      </main>
    </>
  );
}