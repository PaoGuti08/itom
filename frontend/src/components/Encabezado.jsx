import { Link, useLocation } from "react-router-dom";
import { useSesion } from "../sesion.jsx";
import { administracionPara } from "../menu.js";
import tommyDerecha from "../assets/tommy-derecha.png";
import tommyLadeada from "../assets/tommy-ladeada.png";
import logo from "../assets/itom-logo.png";
import Campana from "./Campana.jsx";
import ChatTommy from "./ChatTommy.jsx";


export default function Encabezado() {
  const { usuario, cerrar } = useSesion();
  const { pathname } = useLocation();
  const admin = administracionPara(usuario);

  // Sin menú de módulos: se entra a cada módulo desde las tarjetas del inicio (el logo lleva al inicio)
  return (
    <>
    {/* Tommy flotante en todas las pantallas (menos en el Portal de Ayuda, donde ya está) */}
    {!pathname.startsWith("/ayuda") && <ChatTommy />}
    <header className="encabezado">
      <Link to="/" className="marca" title="Inicio">
        {/* Tommy: al pasar el mouse ladea la cabeza un momento y vuelve */}
        <span className="tommy" aria-hidden="true">
          <img src={tommyDerecha} alt="" className="tommy-derecha" />
          <img src={tommyLadeada} alt="" className="tommy-ladeada" />
        </span>
        <img src={logo} alt="ITOM" className="logo-itom" />
      </Link>

      <div className="usuario">
        {/* El cargo se ve completo; las regionales o la zona salen al pasar el mouse */}
        <span title={usuario.alcance || undefined}>
          <strong>{usuario.nombre}</strong>
          <small>{usuario.cargo}</small>
        </span>
        <Link to="/ayuda" className={`icono-ayuda${pathname.startsWith("/ayuda") ? " actual" : ""}`} title="Portal de Ayuda" aria-label="Portal de Ayuda">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="9.5" />
            <path d="M9.2 9.2a2.9 2.9 0 0 1 5.6 1c0 1.9-2.8 2.4-2.8 4" />
            <path d="M12 17.4h.01" />
          </svg>
        </Link>
        {admin.length > 0 && (
          // Administración: personas, invitados y cargos (soporte de la plataforma, no un módulo de ITOM)
          <div className={`menu-modulo admin${admin.some((o) => pathname.startsWith(o.a)) ? " actual" : ""}`}>
            <button type="button" className="icono-admin" aria-haspopup="true" title="Administración" aria-label="Administración">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </button>
            <ul className="submenu">
              <li className="titulo-submenu"><strong>Administración</strong></li>
              {admin.map((o) => <li key={o.texto}><Link to={o.a}>{o.texto}</Link></li>)}
            </ul>
          </div>
        )}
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
    </>
  );
}