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

// Roles que pueden registrar entradas y movimientos (los mismos que valida el backend)
export const ROLES_REGISTRO = ["gestor", "analista", "coordinador"];

// Movimientos posibles según el estado actual del activo (las mismas reglas del backend)
export const MOVIMIENTOS_POR_ESTADO = {
  bodega: ["asignacion", "traslado", "envio_reparacion", "retiro"],
  asignado: ["traslado", "envio_reparacion", "retiro"],
  en_reparacion: ["retorno_reparacion", "retiro"],
  retirado: [],
};

// Movimientos que llevan el activo a un lugar nuevo
export const CON_DESTINO = ["asignacion", "traslado", "retorno_reparacion"];

// Deja solo los datos del destino que necesita el backend
export function destinoParaEnviar(v) {
  if (v.sedeId) return { sedeId: v.sedeId };
  if (v.tiendaId) return { tiendaId: v.tiendaId };
  if (v.rodamiento) {
    return { rodamiento: true, responsable: v.responsable, cargoResponsable: v.cargoResponsable, regionalId: v.regionalId };
  }
  return {};
}

// Fecha de hoy como "AAAA-MM-DD", el formato de los campos de fecha
export const hoy = () => new Date().toLocaleDateString("en-CA");

// Despachos
export const ORIGENES = {
  mayorista: "Compra mayorista",
  compra_directa: "Compra directa",
  caja_menor: "Caja menor",
  colaboracion_ti: "Colaboración TI", // celulares que despacha Colaboración TI
};

export const RECEPCION = {
  pendiente: "Pendiente",
  recibido: "Recibido",
  danado: "Dañado",
  faltante: "Faltante",
};
// Tipo de equipo en minúscula con mayúscula inicial ("COMPUTADOR PORTATIL" -> "Computador portatil").
// Las siglas siguen en mayúscula: "CPU POS" -> "CPU POS".
const SIGLAS = new Set(["AP", "CPU", "NCR", "PC", "PDA", "POE", "POS", "SSD", "TV"]);
export function tipoEquipo(nombre) {
  return String(nombre ?? "").toLowerCase().split(" ")
    .map((p, i) => (SIGLAS.has(p.toUpperCase()) ? p.toUpperCase() : i === 0 ? p.charAt(0).toUpperCase() + p.slice(1) : p))
    .join(" ");
}
// Modelo siempre en mayúscula
export const modeloEquipo = (m) => String(m?.descripcion || m?.modelo || "").toUpperCase();
