import { Link, useLocation } from "react-router-dom";
import { useSesion } from "../sesion.jsx";
import { modulosPara, listo } from "../menu.js";
import tommyDerecha from "../assets/tommy-derecha.png";
import tommyLadeada from "../assets/tommy-ladeada.png";
import logo from "../assets/itom-logo.png";
import Campana from "./Campana.jsx";


export default function Encabezado() {
  const { usuario, cerrar } = useSesion();
  const { pathname } = useLocation();
  const modulos = modulosPara(usuario);

  // El módulo en el que estás queda resaltado
  const actual = (m) => m.opciones.some((o) => o.a && pathname.startsWith(o.a.split("?")[0]));

  return (
    <header className="encabezado">
      <Link to="/" className="marca" title="Inicio">
        {/* Tommy: al pasar el mouse ladea la cabeza un momento y vuelve */}
        <span className="tommy" aria-hidden="true">
          <img src={tommyDerecha} alt="" className="tommy-derecha" />
          <img src={tommyLadeada} alt="" className="tommy-ladeada" />
        </span>
        <img src={logo} alt="ITOM" className="logo-itom" />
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
        {/* El cargo se ve completo; las regionales o la zona salen al pasar el mouse */}
        <span title={usuario.alcance || undefined}>
          <strong>{usuario.nombre}</strong>
          <small>{usuario.cargo}</small>
        </span>
        <Campana />
        <button className="salir" onClick={cerrar} title="Cerrar sesión">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <path d="M16 17l5-5-5-5" />
            <path d="M21 12H9" />
          </svg>
          Salir
        </button>
      </div>
    </header>
  );
}