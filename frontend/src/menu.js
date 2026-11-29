// Módulos de ITOM y sus opciones, según el rol.
// Lo usan el menú de arriba (Encabezado) y las tarjetas del inicio.
// Una opción sin "a" (dirección) es de un módulo que aún no está construido.
export function modulosPara(usuario, opciones = false) {
  // El invitado solo consulta los indicadores del Portal de Informes
  if (usuario.rol === "invitado") {
    return [{
      titulo: "Portal de Informes",
      texto: "Indicadores de Operaciones de TI, calculados por ITOM.",
      opciones: [{ texto: "Informes por período", a: "/informes" }, { texto: "Tablero de indicadores", a: "/informes/indicadores" }],
    }];
  }

  const rol = usuario.rol;
  const veInforme = ["gestor", "subgerencia"].includes(rol);
  const veEquipo = ["gestor", "subgerencia", "coordinador"].includes(rol) || usuario.esAdmin;
  const veInvitados = rol === "subgerencia" || usuario.esAdmin;
  const veMaestro = rol === "gestor";
  const veCelulares = ["gestor", "coordinador", "analista", "colaboracion_ti"].includes(rol) || usuario.esAdmin;

  const activos = {
    titulo: "Activos",
    texto: "Consulta los equipos ya comprados por serial, IMEI o responsable, y las POS en falla.",
    opciones: [
      // Los celulares (y todo equipo) aparecen aquí cuando ya se compraron y entraron al inventario
      { texto: "Consultar activos", a: "/activos" },
      // Las POS son activos: desde POS Defective y Offline se abren las recuperadas y el informe diario
      ...(rol !== "colaboracion_ti" ? [{ texto: "POS Defective y Offline", a: "/pos" }] : []),
    ],
  };
  // Compras: solicitudes de compra (otros activos) y de celulares, cada una con su revisión regional
  // y sus aprobadas (sub: true, se ven con sangría en el panel del inicio), renovación por obsolescencia y despachos.
  // Colaboración TI solo ve aquí las aprobadas de celulares (sus lotes) y los despachos.
  const gestora = rol === "gestor" || usuario.esAdmin;
  const compras = {
    titulo: "Compras",
    texto: "Solicitudes de equipos y de celulares con su revisión, renovación por obsolescencia y despachos a las regionales.",
    opciones: [
      ...(rol !== "colaboracion_ti"
        ? [
            { texto: "Solicitudes de compra (otros activos)", a: "/compras" },
            ...(gestora ? [{ texto: "Revisión de solicitud regional", a: "/compras?vista=revision", sub: true }] : []),
            { texto: "Solicitud regional aprobada", a: "/compras?vista=aprobadas", sub: true },
          ]
        : []),
      ...(veCelulares ? [{ texto: "Solicitudes de celulares", a: "/celulares" }] : []),
      ...(gestora ? [{ texto: "Revisión de solicitud regional", a: "/celulares/revision", sub: true }] : []),
      ...(gestora || rol === "colaboracion_ti" ? [{ texto: "Solicitud regional aprobada", a: "/celulares/lotes", sub: true }] : []),
      ...(rol !== "colaboracion_ti" ? [{ texto: "Renovación por obsolescencia", a: "/renovacion" }] : []),
      { texto: "Despachos", a: "/despachos" },
    ],
  };
  const conectividad = {
    titulo: "Conectividad",
    texto: "Servicios de conectividad por sede y sus casos con el operador.",
    opciones: [
      { texto: "Servicios por tienda", a: "/conectividad" },
      { texto: "Casos", a: "/conectividad?vista=casos" },
    ],
  };
  const backlog = {
    titulo: "Backlog",
    texto: "Casos de la mesa de ayuda por coordinador y asistente.",
    opciones: veInforme ? [{ texto: rol === "gestor" ? "Cargar reporte y ver backlog" : "Backlog por coordinador y asistente", a: "/informes?pestana=bkl&tipo=semanal" }] : [],
  };
  const informes = {
    titulo: "Portal de Informes",
    texto: "Informes calculados por ITOM, listos para exportar a Excel.",
    opciones: veInforme
      ? [
          { texto: "Informes por período", a: "/informes" },
          { texto: "Tablero de indicadores", a: "/informes/indicadores" },
          { texto: "Informe semanal de POS", a: "/informes/pos-semanal" },
        ]
      : [],
  };
  const tiendas = {
    titulo: "Tiendas",
    texto: "Todas las tiendas con su estado, ubicación y responsables, y el maestro que las carga.",
    opciones: [
      { texto: "Consultar tiendas", a: "/consulta-tiendas" },
      ...(veMaestro ? [{ texto: "Maestro de tiendas", a: "/tiendas" }] : []),
    ],
  };
  // Administración: las personas que entran a ITOM y los cargos de la compañía
  const administracion = {
    titulo: "Administración",
    texto: "Personas e invitados que entran a ITOM, y los cargos con su gama de celular.",
    opciones: [
      ...(veEquipo ? [{ texto: "Mi equipo", a: "/equipo" }] : []),
      ...(veInvitados ? [{ texto: "Invitados", a: "/invitados" }] : []),
      ...(rol === "gestor" || usuario.esAdmin ? [{ texto: "Cargos y gamas", a: "/cargos" }] : []),
    ],
  };

  // Orden del menú y de las tarjetas del inicio.
  // Administración no es un módulo: es soporte de la plataforma y va como ícono arriba (administracionPara).
  // Colaboración TI (Gestor de Activos y Analista de Colaboración IT) trabaja con Activos, Compras (lotes de celulares
  // y despachos), Tiendas y Conectividad.
  // El Portal de Informes es solo para la gestora y la subgerencia: los regionales no lo ven.
  const modulos = rol === "colaboracion_ti"
    ? [activos, compras, tiendas, conectividad]
    : [activos, compras, tiendas, conectividad, backlog, ...(veInforme || usuario.esAdmin ? [informes] : [])];
  return opciones ? administracion : modulos;
}

// Opciones de Administración (ícono de arriba); vacío si la persona no administra nada
export const administracionPara = (usuario) => (usuario.rol === "invitado" ? [] : modulosPara(usuario, true).opciones);

// Un módulo está "listo" si tiene al menos una opción con dirección
export const listo = (m) => m.opciones.some((o) => o.a);