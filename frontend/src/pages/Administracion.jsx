import { Link } from "react-router-dom";
import Encabezado from "../components/Encabezado.jsx";
import { useSesion } from "../sesion.jsx";
import { modulosPara } from "../menu.js";

// Descripción de cada opción de Administración
const DESCRIPCION = {
  "/equipo": "Personas y su acceso.",
  "/invitados": "Quién entra como invitado.",
  "/tiendas": "Cargas de TiendasSAP y BCT.",
};

export default function Administracion() {
  const { usuario } = useSesion();
  const modulo = modulosPara(usuario).find((m) => m.titulo === "Administración");
  const opciones = modulo?.opciones ?? [];

  return (
    <>
      <Encabezado />
      <main className="contenido">
        <Link to="/" className="volver">← Inicio</Link>
        <h1>Administración</h1>
        <p className="suave">Personas y maestro de tiendas.</p>
        <section className="modulos">
          {opciones.map((o) => (
            <Link key={o.a} to={o.a} className="tarjeta modulo">
              <h2>{o.texto}</h2>
              <p className="suave">{DESCRIPCION[o.a]}</p>
            </Link>
          ))}
          {opciones.length === 0 && <p className="suave">No tienes opciones de administración.</p>}
        </section>
      </main>
    </>
  );
}