// Cargos oficiales de cada rol. Se eligen de una lista para que todos queden escritos igual.
// (E) = encargo: la persona está en período de prueba de un ascenso durante 6 meses.
// Aprendiz: contrato con fecha de fin.
export const CARGOS = {
  analista: ["Analista IT Regional • Sistemas", "Aprendiz Universitario Profesional • Sistemas"],
  coordinador: ["Coordinador Tecnología Regional • Sistemas", "Coordinador Tecnología Regional (E) • Sistemas"],
  subgerencia: ["Subgerente Operaciones It Tiendas • Sistemas", "Subgerente Operaciones It Tiendas (E) • Sistemas"],
  gestor: ["Gestor De Operaciones y Servicios • Sistemas", "Gestor de Compras Operaciones IT • Sistemas"],
  colaboracion_ti: ["Gestor De Activos • Sistemas", "Analista de Colaboración IT • Sistemas"],
  invitado: [
    "Director Tecnologia Nacional • Sistemas",
    "Gerente De Operaciones • Sistemas",
    "Gerente de Infraestructura Nacional • Sistemas",
    "Coordinador De Infraestructura Nacional • Sistemas",
    "Coordinador Colaboración IT • Sistemas",
  ],
};

export const MESES_ENCARGO = 6;

// "aprendiz", "encargo" o null (cargo de planta)
export function tipoTemporal(cargo) {
  if (/^Aprendiz/i.test(cargo ?? "")) return "aprendiz";
  if (/\(E\)/.test(cargo ?? "")) return "encargo";
  return null;
}

// "Coordinador Tecnología Regional (E) • Sistemas" → "Coordinador Tecnología Regional • Sistemas"
export const sinEncargo = (cargo) => cargo.replace(/\s*\(E\)/, "");

const hoy = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};
const leerDia = (valor) => {
  const texto = String(valor ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return null;
  const d = new Date(`${texto}T00:00:00`);
  return isNaN(d) ? null : d;
};
export const masMeses = (fecha, meses) => {
  const d = new Date(fecha);
  d.setMonth(d.getMonth() + meses);
  return d;
};

// Fechas de un cargo temporal. Devuelve { inicio, fin } o { error }. Para un cargo de planta, las dos son null.
// Encargo: el inicio es obligatorio (si no llega, hoy) y el fin, si no llega, es inicio + 6 meses.
// Aprendiz: solo el fin, obligatorio y posterior a hoy.
export function fechasDelCargo(cargo, inicioPedido, finPedido) {
  const tipo = tipoTemporal(cargo);
  if (!tipo) return { inicio: null, fin: null };
  const maximo = masMeses(hoy(), 24);

  if (tipo === "aprendiz") {
    const fin = leerDia(finPedido);
    if (!fin) return { error: "Escribe la fecha de fin del contrato del aprendiz" };
    if (fin <= hoy() || fin > maximo) return { error: "El fin del contrato debe ser posterior a hoy y dentro de los próximos dos años" };
    return { inicio: null, fin };
  }

  const inicio = inicioPedido ? leerDia(inicioPedido) : hoy();
  if (!inicio) return { error: "La fecha de inicio del encargo no es válida" };
  if (inicio < masMeses(hoy(), -24) || inicio > maximo) return { error: "La fecha de inicio del encargo no es válida" };
  const fin = finPedido ? leerDia(finPedido) : masMeses(inicio, MESES_ENCARGO);
  if (!fin || fin <= inicio || fin > masMeses(inicio, 24)) return { error: "El fin del encargo debe ser posterior al inicio" };
  return { inicio, fin };
}