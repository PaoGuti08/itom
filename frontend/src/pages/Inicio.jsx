import { useState } from "react";
import { Link } from "react-router-dom";
import Encabezado from "../components/Encabezado.jsx";
import { useSesion } from "../sesion.jsx";
import { modulosPara, listo } from "../menu.js";
import robot from "../assets/robot-completo.png";

export default function Inicio() {
  const { usuario } = useSesion();
  const nombre = usuario.nombre.split(" ")[0];
  const modulos = modulosPara(usuario);
  // Módulo abierto en el panel de la derecha (se recuerda al volver al inicio)
  const [elegido, setElegido] = useState(() => sessionStorage.getItem("moduloInicio"));
  const abierto = modulos.find((m) => m.titulo === elegido && listo(m)) ?? null;
  function elegir(m) {
    const nuevo = abierto?.titulo === m.titulo ? null : m.titulo;
    setElegido(nuevo);
    if (nuevo) sessionStorage.setItem("moduloInicio", nuevo);
    else sessionStorage.removeItem("moduloInicio");
  }

  return (
    <>
      <Encabezado />
      <div className="pagina-inicio">
      <main className="contenido">
        <section className="bienvenida">
          <img src={robot} alt="Robot de ITOM" />
          <div>
            <h1>Hola, {nombre}</h1>
            <p className="suave">¿Qué quieres hacer hoy?</p>
          </div>
        </section>
        <div className={`inicio-modulos${abierto ? " con-panel" : ""}`}>
          <section className="modulos">
            {modulos.length === 0 && (
              <div className="tarjeta modulo pronto">
                <h2>Reportes</h2>
                <p className="suave">Indicadores de los activos de Operaciones de TI.</p>
                <span className="etiqueta-pronto">Próximamente</span>
              </div>
            )}
            {modulos.map((m) => (
              <button
                key={m.titulo}
                type="button"
                className={`tarjeta modulo${listo(m) ? "" : " pronto"}${abierto?.titulo === m.titulo ? " elegido" : ""}`}
                disabled={!listo(m)}
                aria-expanded={abierto?.titulo === m.titulo}
                onClick={() => elegir(m)}
              >
                <h2>{m.titulo}</h2>
                <p className="suave">{m.texto}</p>
                {!listo(m) && <span className="etiqueta-pronto">Próximamente</span>}
              </button>
            ))}
          </section>

          {abierto && (
            <aside className="tarjeta panel-modulo" aria-label={`Opciones de ${abierto.titulo}`}>
              <div className="titulo-panel">
                <h2>{abierto.titulo}</h2>
                <button type="button" className="enlace cerrar-panel" onClick={() => elegir(abierto)} aria-label="Cerrar">✕</button>
              </div>
              <p className="suave">{abierto.texto}</p>
              <ul className="opciones-modulo">
                {abierto.opciones.map((o) => (
                  <li key={o.a ?? o.texto} className={o.sub ? "sub" : undefined}>
                    {o.a ? (
                      <Link to={o.a}>{o.texto}</Link>
                    ) : (
                      <span className="pronto">
                        {o.texto} <span className="etiqueta-pronto">Próximamente</span>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </aside>
          )}
        </div>
      </main>
      </div>
    </>
  );
}