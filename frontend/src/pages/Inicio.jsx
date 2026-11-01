import { Link } from "react-router-dom";
import Encabezado from "../components/Encabezado.jsx";
import { useSesion } from "../sesion.jsx";
import robot from "../assets/robot-completo.png";

// Módulos que aún no están construidos
const PRONTO = [
  { titulo: "Solicitudes", texto: "Registra solicitudes de equipos con ticket y síguelas hasta la entrega." },
  { titulo: "Conectividad", texto: "Servicios de conectividad por sede y sus casos con el operador." },
  { titulo: "Renovación", texto: "Equipos candidatos a renovación por garantía, arrendamiento o antigüedad." },
  { titulo: "Indicadores", texto: "Tablero de indicadores e informe semanal." },
];

function Pronto({ titulo, texto }) {
  return (
    <div className="tarjeta modulo pronto">
      <h2>{titulo}</h2>
      <p className="suave">{texto}</p>
      <small>Próximamente</small>
    </div>
  );
}

export default function Inicio() {
  const { usuario } = useSesion();
  const nombre = usuario.nombre.split(" ")[0];
  const invitado = usuario.rol === "invitado";
  const veUsuarios = ["subgerencia", "coordinador"].includes(usuario.rol) || usuario.esAdmin;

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
            <Pronto titulo="Reportes" texto="Indicadores de los activos de Operaciones de TI." />
          ) : (
            <>
              <Link to="/activos" className="tarjeta modulo">
                <h2>Activos</h2>
                <p className="suave">Consulta equipos por serial, IMEI, activo fijo, responsable o tienda, y registra entradas.</p>
              </Link>
              <Link to="/despachos" className="tarjeta modulo">
                <h2>Despachos</h2>
                <p className="suave">Equipos despachados a las regionales y su recepción.</p>
              </Link>
              <Link to="/pos" className="tarjeta modulo">
                <h2>POS en falla</h2>
                <p className="suave">Carga el corte de monitoreo y sigue las novedades de POS por coordinador.</p>
              </Link>
              {veUsuarios && (
                <Link to="/usuarios" className="tarjeta modulo">
                  <h2>Usuarios</h2>
                  <p className="suave">Tu equipo e invitados: agregar personas, suspender y reactivar su acceso.</p>
                </Link>
              )}
              {PRONTO.map((m) => <Pronto key={m.titulo} {...m} />)}
            </>
          )}
        </section>
      </main>
    </>
  );
}