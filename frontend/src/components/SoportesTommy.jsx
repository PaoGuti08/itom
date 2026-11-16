import tommy from "../assets/tommy-mascota.png";

// Tommy al lado del formulario: la lista de lo que debe tener el ticket de Aranda,
// con un círculo que se llena a medida que se marcan los soportes.
// Los soportes "en lo posible" no cuentan para el círculo ni impiden enviar.
export default function SoportesTommy({ soportes, marcados, ticket, onCambiar, soloLectura = false }) {
  const obligatorios = soportes.filter((s) => !s.opcional);
  const hechos = obligatorios.filter((s) => marcados.includes(s.clave)).length;
  const avance = obligatorios.length ? hechos / obligatorios.length : 0;
  const completo = obligatorios.length > 0 && hechos === obligatorios.length;

  // Círculo de progreso (SVG): el trazo se dibuja según el avance
  const R = 26;
  const vuelta = 2 * Math.PI * R;

  function marcar(clave) {
    onCambiar(marcados.includes(clave) ? marcados.filter((c) => c !== clave) : [...marcados, clave]);
  }

  return (
    <aside className={`tommy-soportes${completo ? " completo" : ""}`}>
      <div className="tommy-cabeza">
        <img src={tommy} alt="Tommy" width="72" height="72" />
        <p className="tommy-globo">
          {!soportes.length
            ? <><b>¡Hola! Soy Tommy</b> y te ayudaré con tu solicitud. Elige el tipo y te diré qué debe tener el ticket.</>
            : completo
              ? "¡Listo! El ticket tiene todo lo necesario."
              : <>Antes de enviar, revisa que el ticket {ticket ? <b>{ticket}</b> : "de Aranda"} tenga:</>}
        </p>
      </div>

      {soportes.length > 0 && (
        <>
          <div className="tommy-progreso">
            <svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">
              <circle cx="32" cy="32" r={R} className="pista" />
              <circle
                cx="32" cy="32" r={R} className="avance"
                strokeDasharray={vuelta} strokeDashoffset={vuelta * (1 - avance)}
                transform="rotate(-90 32 32)"
              />
            </svg>
            <span className="tommy-cifra">{hechos}/{obligatorios.length}</span>
            <span className="suave">soportes</span>
          </div>

          <ul className="tommy-lista">
            {soportes.map((s) => (
              <li key={s.clave}>
                <label className={`casilla${marcados.includes(s.clave) ? " hecho" : ""}`}>
                  <input
                    type="checkbox" checked={marcados.includes(s.clave)} disabled={soloLectura}
                    onChange={() => marcar(s.clave)}
                  />
                  <span>{s.texto}{s.opcional && <em className="suave"> (si es posible)</em>}</span>
                </label>
              </li>
            ))}
          </ul>
        </>
      )}
    </aside>
  );
}