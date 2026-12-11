import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useSesion } from "../sesion.jsx";
import { modulosPara } from "../menu.js";
import { PREGUNTAS, GUIA, responder } from "../lib/ayuda.js";
import Encabezado from "../components/Encabezado.jsx";
import tommy from "../assets/tommy-mascota.png";

// Portal de Ayuda: Tommy responde preguntas, preguntas frecuentes y guía de usuario de los módulos de cada persona.
const VISTAS = [["preguntas", "Preguntas frecuentes"], ["guia", "Guía de usuario"], ["contacto", "¿Necesitas más ayuda?"]];

export default function PortalAyuda() {
  const { usuario } = useSesion();
  const [params, setParams] = useSearchParams();
  const vista = VISTAS.some(([k]) => k === params.get("vista")) ? params.get("vista") : "preguntas";
  const [texto, setTexto] = useState("");
  const [pregunta, setPregunta] = useState("");
  const [util, setUtil] = useState(null);
  const [modulo, setModulo] = useState("Todos");

  // Solo la ayuda de los módulos que la persona tiene
  const suyos = useMemo(() => ["General", ...modulosPara(usuario).filter((m) => m.titulo !== "Portal de Ayuda" && m.opciones.some((o) => o.a)).map((m) => m.titulo)], [usuario]);
  const preguntas = PREGUNTAS.filter((x) => suyos.includes(x.modulo));
  const guia = GUIA.filter((g) => suyos.includes(g.modulo));
  const respuestas = pregunta ? responder(pregunta, preguntas) : [];
  const mejor = respuestas[0];
  const nombre = usuario.nombre.split(" ")[0];

  function preguntar(e) {
    e.preventDefault();
    setPregunta(texto);
    setUtil(null);
  }

  return (
    <>
      <Encabezado />
      <main className="contenido ancho portal-ayuda">
        <Link to="/" className="volver">← Inicio</Link>

        <section className="ayuda-hero">
          <img src={tommy} alt="Tommy" className="ayuda-tommy" />
          <div className="ayuda-charla">
            <p className="ayuda-globo">
              {!pregunta ? <><b>¡Hola, {nombre}! Soy Tommy.</b> Escríbeme tu duda sobre ITOM y busco la respuesta, o revisa las preguntas frecuentes y la guía de usuario.</>
                : mejor ? <><b>{mejor.p}</b><br />{mejor.r}</>
                  : <>No encontré una respuesta para eso. Prueba con otras palabras, revisa la guía de usuario o escríbele a la gestora.</>}
            </p>
            {mejor && util === null && (
              <div className="ayuda-util">¿Te sirvió?
                <button type="button" className="enlace" onClick={() => setUtil(true)}>Sí</button>
                <button type="button" className="enlace" onClick={() => setUtil(false)}>No</button>
              </div>
            )}
            {util === true && <p className="texto-bien ayuda-util">¡Qué bien! Aquí estoy si necesitas algo más.</p>}
            {util === false && respuestas.length > 1 && (
              <div className="ayuda-otras"><span className="suave">Quizás buscabas:</span>
                {respuestas.slice(1, 4).map((x) => <button key={x.p} type="button" className="enlace" onClick={() => { setTexto(x.p); setPregunta(x.p); setUtil(null); }}>{x.p}</button>)}
              </div>
            )}
            {util === false && respuestas.length <= 1 && <p className="suave ayuda-util">Revisa “¿Necesitas más ayuda?” para saber a quién escribir.</p>}
            <form className="ayuda-pregunta" onSubmit={preguntar}>
              <input type="search" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ej.: ¿hasta cuándo puedo enviar una solicitud de compra?" aria-label="Pregúntale a Tommy" />
              <button type="submit" disabled={!texto.trim()}>Preguntar</button>
            </form>
          </div>
        </section>

        <div className="pestanas">
          {VISTAS.map(([k, t]) => <button key={k} type="button" className={`enlace pestana${vista === k ? " activa" : ""}`} onClick={() => setParams({ vista: k })}>{t}</button>)}
        </div>

        {vista === "preguntas" && (
          <>
            <nav className="mt" aria-label="Módulo">
              {["Todos", ...suyos].map((m) => <button key={m} type="button" className={modulo === m ? "on" : ""} onClick={() => setModulo(m)}>{m}</button>)}
            </nav>
            {suyos.filter((m) => modulo === "Todos" || m === modulo).map((m) => {
              const del = preguntas.filter((x) => x.modulo === m);
              return del.length > 0 && (
                <section key={m} className="tarjeta ayuda-grupo">
                  <h2>{m}</h2>
                  {del.map((x) => (
                    <details key={x.p} className="ayuda-faq">
                      <summary>{x.p}</summary>
                      <p>{x.r}</p>
                    </details>
                  ))}
                </section>
              );
            })}
          </>
        )}

        {vista === "guia" && (
          <div className="ayuda-guia">
            {guia.map((g, i) => (
              <section key={g.modulo} className="tarjeta ayuda-paso" style={{ "--ac": ["#2f6fd6", "#1f9d55", "#7b5ea7", "#e08a2b", "#0f8a8f", "#d1495b", "#173f7a"][i % 7] }}>
                <span className="antetitulo">{g.modulo}</span>
                <h2>{g.titulo}</h2>
                <ol>{g.pasos.map((p) => <li key={p}>{p}</li>)}</ol>
                <Link to={g.a} className="ayuda-ir">{g.modulo === "General" ? "Ir al inicio" : `Ir a ${g.modulo}`} →</Link>
              </section>
            ))}
          </div>
        )}

        {vista === "contacto" && (
          <section className="tarjeta ayuda-grupo">
            <h2>¿A quién escribo?</h2>
            <ul className="ayuda-contacto">
              <li><b>Dudas de uso, permisos o contraseña:</b> tu coordinador o la gestora de Operaciones TI, desde Mi equipo.</li>
              <li><b>Una falla de un equipo, una POS o el internet de una tienda:</b> crea el ticket en la mesa de ayuda; ITOM pide ese número de ticket en cada registro.</li>
              <li><b>Algo de ITOM no funciona como debería:</b> escríbele a la gestora con la pantalla, la hora y una captura; si aparece un mensaje de error, cópialo tal cual.</li>
            </ul>
            <p className="suave">Consejo de Tommy: el ícono ⓘ al lado de cada título explica esa pantalla sin salir de ella.</p>
          </section>
        )}
      </main>
    </>
  );
}
