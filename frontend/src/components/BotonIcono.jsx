// Botones con solo ícono (Mi equipo, Invitados, solicitudes de celulares)

// Íconos de las acciones (trazo fino, como la campana y Salir)
const ICONOS = {
  pausar: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M10 9v6M14 9v6" />
    </>
  ),
  reactivar: (
    <>
      <path d="M3 12a9 9 0 1 0 3-6.7" />
      <path d="M3 4v5h5" />
    </>
  ),
  llave: (
    <>
      <circle cx="8" cy="15" r="4" />
      <path d="M10.8 12.2 20 3M16 7l3 3M18 5l2 2" />
    </>
  ),
  editar: (
    <>
      <path d="M4 20h4L19 9l-4-4L4 16v4z" />
      <path d="M13.5 6.5l4 4" />
    </>
  ),
  inactivar: (
    <>
      <circle cx="9" cy="8" r="4" />
      <path d="M2 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 3 .8" />
      <path d="M17 15l5 5M22 15l-5 5" />
    </>
  ),
  quitarAcceso: (
    <>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
      <path d="M10 15l4 4M14 15l-4 4" />
    </>
  ),
  aprobar: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 12.5l2.7 2.7L16 9.8" />
    </>
  ),
  denegar: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9 9l6 6M15 9l-6 6" />
    </>
  ),
  eliminar: (
    <>
      <path d="M4 7h16M10 11v6M14 11v6" />
      <path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12" />
      <path d="M9 7V4h6v3" />
    </>
  ),
  darAcceso: (
    <>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 7.5-2" />
      <path d="M12 15v2" />
    </>
  ),
};

// Botón con solo ícono: el texto sale en una etiqueta al pasar el mouse (y lo leen los lectores de pantalla)
export default function BotonIcono({ icono, texto, peligro, onClick, disabled = false }) {
  return (
    <button type="button" className={`boton-icono${peligro ? " peligro" : ""}`} onClick={onClick} disabled={disabled} aria-label={texto} data-texto={texto}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {ICONOS[icono]}
      </svg>
    </button>
  );
}