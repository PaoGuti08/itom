// Textos de los estados de una solicitud de celular (los usan la lista, el formulario y la revisión)
export const ESTADOS = {
  borrador: "Borrador",
  enviada: "Enviada",
  aprobada: "Aprobada",
  denegada: "Denegada",
  en_lote: "En Colaboración TI",
  despachada: "Despachada",
};

export function EstadoCelular({ estado }) {
  return <span className={`estado estado-cel-${estado}`}>{ESTADOS[estado] ?? estado}</span>;
}

// Pasos de la línea de tiempo de la solicitud
export const PASOS = ["borrador", "enviada", "aprobada", "en_lote", "despachada"];

// 16 nov 2026, 10:42 a. m.
export const fechaHora = (f) => (f ? new Date(f).toLocaleString("es-CO", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "");
export const fecha = (f) => (f ? new Date(f).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" }) : "");