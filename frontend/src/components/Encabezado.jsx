import { Link, useLocation } from "react-router-dom";
import { useSesion } from "../sesion.jsx";
import { modulosPara, listo } from "../menu.js";
import cabeza from "../assets/robot-cabeza.png";
import Campana from "./Campana.jsx";

export default function Encabezado() {
  const { usuario, cerrar } = useSesion();
  const { pathname } = useLocation();
  const modulos = modulosPara(usuario);

  // El módulo en el que estás queda resaltado
  const actual = (m) => m.opciones.some((o) => o.a && pathname.startsWith(o.a.split("?")[0]));

  return (
    <header className="encabezado">
      <Link to="/" className="marca">
        <img src={cabeza} alt="" />
        <span>ITOM</span>
      </Link>

      {modulos.length > 0 && (
        <nav className="menu">
          {modulos.map((m) =>
            listo(m) ? (
              <div key={m.titulo} className={`menu-modulo${actual(m) ? " actual" : ""}`}>
                <button type="button" className="menu-titulo" aria-haspopup="true">
                  {m.titulo} <span aria-hidden="true">▾</span>
                </button>
                <ul className="submenu">
                  {m.opciones.map((o) => (
                    <li key={o.texto}>
                      {o.a ? <Link to={o.a}>{o.texto}</Link> : <span className="pronto">{o.texto} <small>Próximamente</small></span>}
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <span key={m.titulo} className="menu-titulo pronto" title="Próximamente">{m.titulo}</span>
            ),
          )}
        </nav>
      )}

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
