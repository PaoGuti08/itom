// Contenido del Portal de Ayuda: preguntas frecuentes y guía de usuario por módulo.
// "modulo" es el título del módulo en menu.js: cada persona ve la ayuda de los módulos que tiene.
// "General" aplica a todos.

export const PREGUNTAS = [
  // General
  { modulo: "General", p: "¿Cómo entro a ITOM la primera vez?", r: "Entra con tu correo corporativo y la contraseña temporal que te dio la gestora. ITOM te pide cambiarla antes de seguir: usa mínimo 8 caracteres, con al menos una mayúscula y un número." },
  { modulo: "General", p: "Olvidé mi contraseña o quedé bloqueado, ¿qué hago?", r: "Pide a tu coordinador o a la gestora que restablezca tu contraseña desde Mi equipo; te darán una contraseña temporal. Al entrar con ella, ITOM te pide crear una nueva." },
  { modulo: "General", p: "¿Por qué no veo algunos módulos?", r: "Cada persona ve los módulos de su rol y solo los datos de sus regionales o su zona. Si necesitas un módulo o una regional que no ves, pídelo a la gestora." },
  { modulo: "General", p: "¿Qué es el ícono ⓘ que aparece al lado de los títulos?", r: "Es una ayuda corta de esa pantalla: pasa el mouse por encima (o tócalo en el celular) y ves qué hace y qué debes tener en cuenta." },
  { modulo: "General", p: "¿Para qué es la campana de arriba?", r: "Ahí llegan los avisos de ITOM: solicitudes denegadas para corregir, despachos que van en camino a tu regional, cargos por crear y otros pendientes. Da clic en un aviso para ir directo a lo que debes hacer." },
  { modulo: "General", p: "¿Cómo entra un invitado?", r: "Solo las personas de la lista de Invitados pueden entrar. No usan contraseña: escriben su correo en Ingreso de invitados y les llega un código para entrar. Solo consultan los indicadores del Portal de Informes." },
  { modulo: "General", p: "¿ITOM reemplaza la mesa de ayuda o Aranda?", r: "No. Los tickets se siguen creando en la mesa de ayuda; ITOM pide el número del ticket y revisa que tenga los soportes, y lleva el control de activos, compras, POS, conectividad y backlog que antes estaba en hojas de Excel." },
  { modulo: "General", p: "¿Los datos que veo en el ambiente de pruebas son reales?", r: "No. En el ambiente académico todos los datos son ficticios: tiendas, personas, seriales y casos son inventados." },

  // Activos
  { modulo: "Activos", p: "¿Cómo busco un equipo?", r: "En Activos › Consultar activos escribe el serial, el IMEI, el activo fijo o el correo del responsable. Da clic en el equipo para ver su ficha y todo su historial de movimientos." },
  { modulo: "Activos", p: "¿Cómo registro un traslado, una asignación o un envío a reparación?", r: "Abre la ficha del activo y usa Registrar movimiento. Elige el tipo, el origen y el destino (tienda, sede o persona) y el ticket de la mesa de ayuda. Puedes adjuntar el acta en PDF." },
  { modulo: "Activos", p: "¿Cómo adjunto el acta de entrega firmada?", r: "Al registrar el movimiento elige el PDF en Acta de entrega. Si el acta se firma después, abre la ficha del activo y, en el historial, usa Adjuntar acta (PDF) en ese movimiento. Con Ver acta la abres cuando la necesites." },
  { modulo: "Activos", p: "¿Para qué sirve Importar Intune?", r: "La gestora sube la exportación de dispositivos de Intune. ITOM muestra los seriales repetidos, los equipos que están solo en Intune o solo en ITOM y las diferencias de IMEI, y al confirmar actualiza el último usuario que inició sesión en cada equipo. No crea activos: los que faltan se registran con su entrada." },
  { modulo: "Activos", p: "¿Cuándo un equipo comprado se vuelve activo?", r: "Cuando la regional confirma en Despachos que llegó bien (sin daños, funciona y con accesorios). Hasta ese momento está en camino y no aparece en el inventario." },
  { modulo: "Activos", p: "¿Qué es POS Defective y Offline?", r: "Es el seguimiento de las POS en falla de las tiendas. La gestora carga el reporte en la mañana y en la tarde; ITOM muestra las que siguen en falla, las recuperadas y arma el informe diario para enviar por correo." },

  // Compras
  { modulo: "Compras", p: "¿Hasta cuándo puedo enviar una solicitud de compra para el corte del mes?", r: "La gestora revisa lo enviado hasta el día 15 a las 11:59 p. m. Si el 15 cae sábado o domingo, el corte pasa al lunes siguiente. Lo que llegue después entra en el corte del mes siguiente." },
  { modulo: "Compras", p: "¿Por qué no se habilita el botón Enviar?", r: "Enviar se habilita cuando todos los datos están completos y marcaste los soportes del ticket que pide Tommy al lado del formulario. Puedes guardar como borrador mientras tanto." },
  { modulo: "Compras", p: "Me denegaron una solicitud, ¿qué hago?", r: "Te llega un aviso a la campana con el motivo. Abre la solicitud, corrige lo que se indica (por ejemplo, los soportes del ticket) y envíala de nuevo." },
  { modulo: "Compras", p: "¿Cuándo se revisan las solicitudes de celulares?", r: "Lo enviado hasta el domingo a las 11:59 p. m. se revisa el lunes (o el martes si el lunes es festivo). Con las aprobadas la gestora arma el lote para Colaboración TI." },
  { modulo: "Compras", p: "¿Qué modelos de celular puedo pedir?", r: "Los de la gama del cargo de la persona. Elige el cargo de la lista; si no está, escríbelo y la gestora lo crea en Cargos y gamas." },
  { modulo: "Compras", p: "¿Qué es la renovación por obsolescencia?", r: "Es el cambio de equipos que ya cumplieron su vida útil o están fuera de garantía. Va aparte de las solicitudes de compra: se registra con el ticket y no pasa por la revisión del corte." },
  { modulo: "Compras", p: "¿Cómo confirmo que me llegó un despacho?", r: "En Compras › Despachos abre la guía y, por cada equipo, marca si llegó sin daños, si funciona y si trae los accesorios. Al confirmar, el equipo entra al inventario de tu regional." },

  // Tiendas
  { modulo: "Tiendas", p: "¿De dónde salen los datos de las tiendas?", r: "Del maestro de tiendas: la gestora carga los archivos TiendasSAP y BCT. ITOM guarda el historial de cada cambio (estado, gerente, jefe de zona, traslados)." },
  { modulo: "Tiendas", p: "¿Puedo elegir las columnas de la consulta de tiendas?", r: "Sí. En Consultar tiendas elige las columnas que usas; quedan guardadas para la próxima vez. Da clic en una tienda para ver su ficha completa." },

  // Conectividad
  { modulo: "Conectividad", p: "¿Cómo registro una caída de internet en una tienda?", r: "En Conectividad › Casos crea el caso con la tienda, el tipo de falla, la hora de inicio y el número de caso del operador. Ve registrando los avances; ITOM resalta los casos sin avance por más de 4 horas." },
  { modulo: "Conectividad", p: "¿Cómo sé si una tienda nueva abrió con internet?", r: "En Servicios por tienda ves los canales de cada tienda con su fecha de instalación. El Portal de Informes muestra el porcentaje de aperturas que abrieron con la conectividad ya instalada." },

  // Backlog
  { modulo: "Backlog", p: "¿Cómo cargo el reporte de casos de la mesa de ayuda?", r: "En Backlog usa Cargar reporte, elige la fecha y sube el reporte general de casos (.xlsx o .csv). Si ya había un reporte de esa fecha, se reemplaza." },
  { modulo: "Backlog", p: "¿Cómo se calcula el backlog?", r: "El backlog son los casos abiertos y pendientes por repuesto del reporte del día. Los asignados son los casos registrados en el mes y los cerrados, los asignados que ya están solucionados o cerrados; los cancelados no cuentan." },
  { modulo: "Backlog", p: "¿Qué significa “¿Repite?” en el Top 10?", r: "Indica si el asistente también estaba en el top de mal manejo de backlog del reporte de hace una semana, y en qué puesto estaba." },

  // Portal de Informes
  { modulo: "Portal de Informes", p: "¿Cómo exporto un informe?", r: "Abre el informe (semanal, mensual o anual) y usa Exportar: Excel descarga las tablas y PDF abre la impresión para guardarlo como PDF." },
  { modulo: "Portal de Informes", p: "¿Puedo ver un período anterior?", r: "Sí. En el visor elige uno de los últimos 8 períodos o escribe una fecha y ITOM muestra el período que la contiene, comparado con el anterior." },
  { modulo: "Portal de Informes", p: "¿De dónde salen las cifras de los informes?", r: "Se calculan solas con los datos registrados en ITOM (POS, conectividad, compras, activos y el reporte de backlog). No hay que digitar nada aparte." },
];

export const GUIA = [
  {
    modulo: "General", titulo: "Primeros pasos", a: "/",
    pasos: [
      "Entra con tu correo y la contraseña temporal; ITOM te pide cambiarla.",
      "En el inicio ves las tarjetas de tus módulos. Da clic en una opción para entrar.",
      "El logo de ITOM (Tommy) siempre te devuelve al inicio.",
      "Revisa la campana: ahí llegan los pendientes que te tocan.",
      "Si tienes dudas en una pantalla, pasa el mouse por el ícono ⓘ o vuelve a este portal.",
    ],
  },
  {
    modulo: "Activos", titulo: "Consultar y mover activos", a: "/activos",
    pasos: [
      "Busca el equipo por serial, IMEI, activo fijo o responsable.",
      "Abre la ficha para ver dónde está, su garantía y su historial.",
      "Usa Registrar movimiento para trasladarlo, asignarlo, enviarlo a reparación o retirarlo, siempre con el ticket, y adjunta el acta firmada en PDF.",
      "La gestora concilia el inventario con Importar Intune: revisa la vista previa, descarga el reporte de diferencias y confirma.",
      "Para las POS en falla entra a POS Defective y Offline: carga el reporte de la mañana o la tarde y envía el informe diario.",
    ],
  },
  {
    modulo: "Compras", titulo: "Pedir equipos y celulares", a: "/compras",
    pasos: [
      "Crea la solicitud en Solicitudes de compra o Solicitudes de celulares, con el número del ticket.",
      "Llena los datos del equipo y de la persona; Tommy te muestra los soportes que debe tener el ticket.",
      "Marca los soportes y envía. Compras se revisa con el corte del día 15; celulares, cada lunes.",
      "Si te la deniegan, corrígela con el motivo que llega a la campana y envíala de nuevo.",
      "Cuando llegue el despacho, confírmalo en Despachos para que el equipo entre a tu inventario y regístrale la entrega.",
    ],
  },
  {
    modulo: "Tiendas", titulo: "Consultar tiendas", a: "/consulta-tiendas",
    pasos: [
      "Entra a Consultar tiendas y filtra por regional, estado o nombre.",
      "Elige las columnas que necesitas; ITOM las recuerda.",
      "Da clic en una tienda para ver su ficha: datos, responsables, conectividad, activos y cambios.",
      "La gestora mantiene el maestro cargando TiendasSAP y BCT en Maestro de tiendas.",
    ],
  },
  {
    modulo: "Conectividad", titulo: "Servicios y casos de conectividad", a: "/conectividad",
    pasos: [
      "En Servicios por tienda consulta los canales (principal, respaldo o satelital) de cada tienda.",
      "Cuando una tienda se queda sin internet, crea el caso en Casos con el número del operador.",
      "Registra cada avance; los casos sin avance por más de 4 horas se resaltan.",
      "Cierra el caso con la causa raíz cuando la tienda valide que el servicio volvió.",
    ],
  },
  {
    modulo: "Backlog", titulo: "Seguir el backlog de la mesa de ayuda", a: "/backlog",
    pasos: [
      "La gestora carga cada día el reporte general de casos con Cargar reporte.",
      "Elige el corte en el calendario; ITOM muestra el último reporte hasta esa fecha.",
      "Recorre las hojas, igual que en el libro de Excel: Indicadores generales, mes anterior y por asistente, Tablas Top 10, Comparativa, Casos por estado, Tablas Backlog, Backlog y Reporte general de casos.",
      "En Tablas Top 10 ves si cada asistente repite frente a la semana anterior y el backlog nacional por coordinador.",
      "Descarga el libro completo con Exportar Excel; las definiciones de cada indicador están en la hoja Definiciones.",
    ],
  },
  {
    modulo: "Portal de Informes", titulo: "Consultar los informes", a: "/informes",
    pasos: [
      "En la portada elige el área (POS, Conectividad, Backlog o Compras y Activos) y el tipo de informe: semanal, mensual o anual.",
      "El bloque Operaciones TI muestra el consolidado de todas las áreas.",
      "En el visor cambia de período con los botones o con una fecha; todo se compara con el período anterior.",
      "Exporta a Excel o a PDF para enviarlo o presentarlo.",
      "El Tablero de indicadores muestra la evolución de cada indicador frente a su meta.",
    ],
  },
];

// Busca la pregunta que mejor responde lo que escribió la persona (palabras en común, sin tildes)
const normal = (t) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9ñ ]/g, " ");
const VACIAS = new Set(["como", "que", "para", "por", "una", "uno", "los", "las", "del", "con", "puedo", "hago", "donde", "cuando", "esta", "este", "mis", "the", "son", "hay"]);
const palabras = (t) => normal(t).split(/\s+/).filter((w) => w.length > 2 && !VACIAS.has(w));

export function responder(texto, preguntas = PREGUNTAS) {
  const buscadas = palabras(texto);
  if (!buscadas.length) return [];
  return preguntas
    .map((x) => {
      const enPregunta = palabras(x.p + " " + x.modulo);
      const enRespuesta = palabras(x.r);
      const puntos = buscadas.reduce((s, w) => s + (enPregunta.some((v) => v.startsWith(w.slice(0, 5))) ? 3 : 0) + (enRespuesta.some((v) => v.startsWith(w.slice(0, 5))) ? 1 : 0), 0);
      return { ...x, puntos };
    })
    .filter((x) => x.puntos > 0)
    .sort((a, b) => b.puntos - a.puntos);
}
