// Módulos de ITOM y sus opciones, según el rol.
// Lo usan el menú de arriba (Encabezado) y las tarjetas del inicio.
// Una opción sin "a" (dirección) es de un módulo que aún no está construido.
export function modulosPara(usuario) {
  if (usuario.rol === "invitado") return [];

  const rol = usuario.rol;
  const veInforme = ["gestor", "subgerencia"].includes(rol);
  const veEquipo = ["subgerencia", "coordinador"].includes(rol) || usuario.esAdmin;
  const veInvitados = rol === "subgerencia" || usuario.esAdmin;

  const modulos = [
    {
      titulo: "Activos",
      texto: "Consulta equipos por serial, IMEI, activo fijo, responsable o tienda, y sigue los despachos.",
      opciones: [
        { texto: "Consultar activos", a: "/activos" },
        { texto: "Despachos", a: "/despachos" },
        { texto: "Solicitudes de compra" },
        { texto: "Renovación" },
      ],
    },
    {
      titulo: "POS",
      texto: "Corte de monitoreo, novedades de POS por coordinador e informe semanal.",
      opciones: [
        { texto: "Defective y Offline", a: "/pos" },
        { texto: "Recuperados", a: "/pos?vista=recuperados" },
        ...(veInforme ? [{ texto: "Informe semanal", a: "/pos/informe" }] : []),
      ],
    },
  ];

  if (veEquipo || veInvitados) {
    modulos.push({
      titulo: "Usuarios",
      texto: "Agrega personas, suspende o reactiva su acceso y autoriza invitados.",
      opciones: [
        ...(veEquipo ? [{ texto: "Mi equipo", a: "/equipo" }] : []),
        ...(veInvitados ? [{ texto: "Invitados", a: "/invitados" }] : []),
      ],
    });
  }

  // Módulos que vienen más adelante
  modulos.push(
    { titulo: "Conectividad", texto: "Servicios de conectividad por sede y sus casos con el operador.", opciones: [] },
    { titulo: "Indicadores", texto: "Tablero con los indicadores del área.", opciones: [] },
    { titulo: "Backlog", texto: "Pendientes del área y su seguimiento.", opciones: [] },
  );
  return modulos;
}

// Un módulo está "listo" si tiene al menos una opción con dirección
export const listo = (m) => m.opciones.some((o) => o.a);