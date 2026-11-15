import { useState } from "react";

// Ícono ⓘ: muestra la explicación al pasar el mouse o al dar clic (en celular no hay mouse).
// Reemplaza los párrafos de ayuda debajo de los títulos.
export default function Ayuda({ texto }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <span className={`ayuda${abierta ? " abierta" : ""}`}>
      <button type="button" className="enlace ayuda-icono" aria-label={texto} onClick={() => setAbierta(!abierta)} onBlur={() => setAbierta(false)}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5M12 8h.01" />
        </svg>
      </button>
      <span className="ayuda-texto" role="tooltip">{texto}</span>
    </span>
  );
}

// Triángulo de advertencia, para los errores
export function IconoAdvertencia() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 4 2.5 20h19L12 4z" />
      <path d="M12 10v4M12 17h.01" />
    </svg>
  );
}