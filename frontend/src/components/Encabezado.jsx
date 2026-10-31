import { Link } from "react-router-dom";
import { useSesion } from "../sesion.jsx";
import cabeza from "../assets/robot-cabeza.png";
import Campana from "./Campana.jsx";

export default function Encabezado() {
  const { usuario, cerrar } = useSesion();
  return (
    <header className="encabezado">
      <Link to="/" className="marca">
        <img src={cabeza} alt="" />
        <span>ITOM</span>
      </Link>
      <div className="usuario">
        <span>
          <strong>{usuario.nombre}</strong>
          <small>{usuario.cargo}</small>
          {usuario.alcance && <small>{usuario.alcance}</small>}
        </span>
        <Campana />
        <button className="secundario" onClick={cerrar}>Salir</button>
      </div>
    </header>
  );
}
