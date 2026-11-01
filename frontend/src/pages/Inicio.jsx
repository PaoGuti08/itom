import { Link } from "react-router-dom";
import Encabezado from "../components/Encabezado.jsx";
import { useSesion } from "../sesion.jsx";
import { modulosPara, listo } from "../menu.js";
import robot from "../assets/robot-completo.png";

export default function Inicio() {
  const { usuario } = useSesion();
  const nombre = usuario.nombre.split(" ")[0];
  const modulos = modulosPara(usuario);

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
          {modulos.length === 0 && (
            <div className="tarjeta modulo pronto">
              <h2>Reportes</h2>
              <p className="suave">Indicadores de los activos de Operaciones de TI.</p>
              <small>Próximamente</small>
            </div>
          )}
          {modulos.map((m) => (
            <div key={m.titulo} className={`tarjeta modulo${listo(m) ? "" : " pronto"}`}>
              <h2>{m.titulo}</h2>
              <p className="suave">{m.texto}</p>
              {listo(m) ? (
                <ul className="opciones-modulo">
                  {m.opciones.map((o) => (
                    <li key={o.texto}>
                      {o.a ? <Link to={o.a}>{o.texto} →</Link> : <span className="suave">{o.texto} · <em>Próximamente</em></span>}
                    </li>
                  ))}
                </ul>
              ) : (
                <small>Próximamente</small>
              )}
            </div>
          ))}
        </section>
      </main>
    </>
  );
}