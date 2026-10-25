// Textos y formatos que comparten varias pantallas

export const ESTADOS = {
  bodega: "En bodega",
  asignado: "Asignado",
  en_reparacion: "En reparación",
  retirado: "Retirado",
};

export const MOVIMIENTOS = {
  entrada: "Entrada",
  asignacion: "Asignación",
  traslado: "Traslado",
  envio_reparacion: "Envío a reparación",
  retorno_reparacion: "Retorno de reparación",
  retiro: "Retiro",
};

// Las fechas se guardan sin hora; se muestran en UTC para que no cambie el día
export function fecha(valor) {
  if (!valor) return "—";
  return new Date(valor).toLocaleDateString("es-CO", {
    day: "2-digit", month: "short", year: "numeric", timeZone: "UTC",
  });
}

// Dónde está un activo, en palabras
export function ubicacion(a) {
  if (a.tienda) return `${a.tienda.codigoTienda} · ${a.tienda.nombre}`;
  if (a.sede) return a.sede.nombre;
  if (a.tipoUbicacion === "rodamiento") return `En rodamiento${a.responsable ? ` · ${a.responsable}` : ""}`;
  return "—";
}

// Origen o destino de un movimiento
export function lugar(tienda, sede) {
  if (tienda) return `${tienda.codigoTienda} · ${tienda.nombre}`;
  if (sede) return sede.nombre;
  return null;
}