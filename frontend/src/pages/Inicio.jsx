import { Link } from "react-router-dom";
import Encabezado from "../components/Encabezado.jsx";
import { useSesion } from "../sesion.jsx";
import robot from "../assets/robot-completo.png";
import { ROLES_REGISTRO } from "../formato.js";

export default function Inicio() {
  const { usuario } = useSesion();
  const nombre = usuario.nombre.split(" ")[0];
  const invitado = usuario.rol === "invitado";
  const puedeRegistrar = ROLES_REGISTRO.includes(usuario.rol);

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
          {invitado ? (
            <div className="tarjeta modulo pronto">
              <h2>Reportes</h2>
              <p className="suave">Indicadores de los activos de Operaciones de TI.</p>
              <small>Próximamente</small>
            </div>
          ) : (
            <>
              <Link to="/activos" className="tarjeta modulo">
                <h2>Consultar activo</h2>
                <p className="suave">Busca un equipo por serial, IMEI, activo fijo, responsable o tienda.</p>
              </Link>
              {puedeRegistrar && (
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
                    : puedeRegistrar
                      ? "Consulta los equipos en camino y confirma su recepción."
                      : "Consulta los equipos en camino a las regionales."}
                </p>
              </Link>
              <Link to="/pos" className="tarjeta modulo">
                <h2>POS en falla</h2>
                <p className="suave">Carga el corte de monitoreo y sigue las novedades de POS por coordinador.</p>
              </Link>            
              {(usuario.rol === "subgerencia" || usuario.esAdmin) && (
                <Link to="/invitados" className="tarjeta modulo">
                  <h2>Invitados</h2>
                  <p className="suave">Autoriza quién puede entrar como invitado y mira cuántas veces ha entrado.</p>
                </Link>
              )}
              {(usuario.rol === "subgerencia" || usuario.rol === "coordinador") && (
                <Link to="/equipo" className="tarjeta modulo">
                  <h2>Mi equipo</h2>
                  <p className="suave">Agrega personas y suspende o reactiva su acceso, por ejemplo en vacaciones.</p>
                </Link>
              )}
            </>
          )}
        </section>
      </main>
    </>
  );
}