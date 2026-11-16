import { useState } from "react";

// Campo de contraseña con el ojo para ver lo escrito
export default function CampoClave({ value, onChange, autoComplete, required = true }) {
  const [ver, setVer] = useState(false);
  return (
    <span className="campo-clave">
      <input type={ver ? "text" : "password"} value={value} onChange={onChange} autoComplete={autoComplete} required={required} />
      <button type="button" className="enlace ojo" onClick={() => setVer(!ver)}
        title={ver ? "Ocultar contraseña" : "Ver contraseña"} aria-label={ver ? "Ocultar contraseña" : "Ver contraseña"}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
          <circle cx="12" cy="12" r="3" />
          {ver && <path d="M4 4l16 16" />}
        </svg>
      </button>
    </span>
  );
}