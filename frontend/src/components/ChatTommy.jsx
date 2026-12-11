import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useSesion } from "../sesion.jsx";
import { modulosPara } from "../menu.js";
import { PREGUNTAS, responder } from "../lib/ayuda.js";
import tommy from "../assets/tommy-mascota.png";

// Chat con Tommy: botón flotante abajo a la derecha en todo ITOM.
// Responde con las preguntas frecuentes del Portal de Ayuda de los módulos que la persona tiene.
// La conversación se guarda mientras dure la sesión del navegador.
const CLAVE = "chatTommy";
const SUGERENCIAS = {
  "/compras": "¿Hasta cuándo puedo enviar una solicitud de compra?",
  "/celulares": "¿Cuándo se revisan las solicitudes de celulares?",
  "/activos": "¿Cómo registro un traslado?",
  "/pos": "¿Qué es POS Defective y Offline?",
  "/conectividad": "¿Cómo registro una caída de internet?",
  "/backlog": "¿Cómo se calcula el backlog?",
  "/informes": "¿Cómo exporto un informe?",
  "/consulta-tiendas": "¿De dónde salen los datos de las tiendas?",
  "/despachos": "¿Cómo confirmo que me llegó un despacho?",
};

export default function ChatTommy() {
  const { usuario } = useSesion();
  const { pathname } = useLocation();
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState("");
  const [mensajes, setMensajes] = useState(() => JSON.parse(sessionStorage.getItem(CLAVE) ?? "[]"));
  const fin = useRef(null);

  const suyos = useMemo(() => ["General", ...modulosPara(usuario).filter((m) => m.opciones.some((o) => o.a)).map((m) => m.titulo)], [usuario]);
  const preguntas = PREGUNTAS.filter((x) => suyos.includes(x.modulo));
  const sugerencias = [
    SUGERENCIAS[Object.keys(SUGERENCIAS).find((k) => pathname.startsWith(k))],
    "¿Por qué no veo algunos módulos?", "Olvidé mi contraseña",
  ].filter(Boolean);

  useEffect(() => { sessionStorage.setItem(CLAVE, JSON.stringify(mensajes.slice(-40))); }, [mensajes]);
  useEffect(() => { if (abierto) fin.current?.scrollIntoView({ block: "end" }); }, [mensajes, abierto]);

  function preguntar(p) {
    const q = p.trim();
    if (!q) return;
    const r = responder(q, preguntas);
    const respuesta = r[0]
      ? { de: "tommy", texto: r[0].r, titulo: r[0].p, otras: r.slice(1, 3).map((x) => x.p) }
      : { de: "tommy", texto: "Uy, no encontré una respuesta para eso. Prueba con otras palabras o revisa la guía en el Portal de Ayuda.", ayuda: true };
    setMensajes((m) => [...m, { de: "yo", texto: q }, respuesta]);
    setTexto("");
  }

  if (!usuario) return null;
  return (
    <div className={`chat-tommy${abierto ? " abierto" : ""}`}>
      {abierto && (
        <section className="chat-ventana" role="dialog" aria-label="Chat con Tommy">
          <header>
            <img src={tommy} alt="" />
            <div><strong>Tommy</strong><small>Asistente de ITOM</small></div>
            {mensajes.length > 0 && <button type="button" className="enlace" onClick={() => setMensajes([])} title="Borrar conversación">Limpiar</button>}
            <button type="button" className="enlace chat-cerrar" onClick={() => setAbierto(false)} aria-label="Cerrar chat">✕</button>
          </header>
          <div className="chat-mensajes">
            <p className="chat-burbuja tommy">¡Hola, {usuario.nombre.split(" ")[0]}! Soy Tommy. Pregúntame lo que necesites sobre ITOM.</p>
            {mensajes.map((m, i) => (
              <div key={i} className={`chat-burbuja ${m.de}`}>
                {m.titulo && <b>{m.titulo}</b>}
                <span>{m.texto}</span>
                {m.ayuda && <Link to="/ayuda?vista=guia" onClick={() => setAbierto(false)}>Abrir la guía de usuario →</Link>}
                {m.otras?.length > 0 && (
                  <div className="chat-otras"><small>También te puede servir:</small>
                    {m.otras.map((o) => <button key={o} type="button" className="enlace" onClick={() => preguntar(o)}>{o}</button>)}
                  </div>
                )}
              </div>
            ))}
            <div ref={fin} />
          </div>
          {mensajes.length === 0 && (
            <div className="chat-sugerencias">
              {sugerencias.map((s) => <button key={s} type="button" onClick={() => preguntar(s)}>{s}</button>)}
            </div>
          )}
          <form onSubmit={(e) => { e.preventDefault(); preguntar(texto); }}>
            <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escribe tu pregunta…" aria-label="Pregunta para Tommy" autoFocus />
            <button type="submit" disabled={!texto.trim()} aria-label="Enviar">➤</button>
          </form>
          <Link to="/ayuda" className="chat-portal" onClick={() => setAbierto(false)}>Ir al Portal de Ayuda</Link>
        </section>
      )}
      <button type="button" className="chat-boton" onClick={() => setAbierto(!abierto)} aria-label={abierto ? "Cerrar chat con Tommy" : "Chatear con Tommy"} title="Chatea con Tommy">
        <img src={tommy} alt="" />
        {!abierto && <span className="chat-etiqueta">¿Te ayudo?</span>}
      </button>
    </div>
  );
}
