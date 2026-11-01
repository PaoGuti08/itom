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
      texto: "Corte de monitoreo, novedades de POS por coordinador e informe diario.",
      opciones: [
        { texto: "Defective y Offline", a: "/pos" },
        { texto: "Recuperados", a: "/pos?vista=recuperados" },
        ...(rol === "gestor"
          ? [{ texto: "Enviar informe", a: "/pos/enviar" }, { texto: "Maestro de tiendas (BCT)", a: "/pos/bct" }]
          : []),
      ],
    },
  ];

  if (veEquipo || veInvitados) {
    modulos.push({
      titulo: "Usuarios",
      texto: "Agrega personas, inactiva o reactiva su acceso y autoriza invitados.",
      opciones: [
        ...(veEquipo ? [{ texto: "Mi equipo", a: "/equipo" }] : []),
        ...(veInvitados ? [{ texto: "Invitados", a: "/invitados" }] : []),
      ],
    });
  }

  modulos.push(
    { titulo: "Conectividad", texto: "Servicios de conectividad por sede y sus casos con el operador.", opciones: [] },
    {
      titulo: "Portal de Informes",
      texto: "Informes calculados por ITOM, listos para exportar a Excel.",
      opciones: veInforme ? [{ texto: "Informe semanal de POS", a: "/informes/pos-semanal" }] : [],
    },
    { titulo: "Backlog", texto: "Pendientes del área y su seguimiento.", opciones: [] },
  );
  return modulos;
}

// Un módulo está "listo" si tiene al menos una opción con dirección
export const listo = (m) => m.opciones.some((o) => o.a);