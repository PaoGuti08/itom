// Dibuja la gráfica "POS defectuosas cada mañana" en un canvas.
// La imagen se envía con el informe de la mañana.
// La gráfica crece con los días: cada barra tiene su espacio fijo y el ancho total se ajusta
// (mínimo 360 px y máximo 900 px; con muchos días, las barras se acercan).
// Estilo: barras delgadas con las esquinas de arriba redondeadas, sin marco, líneas guía suaves,
// el día más reciente resaltado y el promedio como línea punteada.
// Las primeras barras son el promedio de cada mes anterior ("Octubre") y las siguientes, los días del mes ("01-Nov"):
// los meses van en gris azulado y con el nombre corto ("Oct"), para distinguirlos de los días.

export const ANCHO_MIN = 360;
export const ANCHO_MAX = 900;
// Ancho en píxeles con que se ve la gráfica en el correo (el backend usa la misma fórmula)
export const anchoGrafica = (dias) => Math.min(ANCHO_MAX, Math.max(ANCHO_MIN, 110 + dias * 56));

const COLOR = {
  titulo: "#1f2937",
  texto: "#6b7280",
  guia: "#eef1f5",
  eje: "#d1d5db",
  mes: "#d5dbe6",          // promedio de un mes anterior: gris azulado
  barra: "#c3cee2",        // días del mes: azul grisáceo suave
  barraHoy: "#112b60",     // el día del informe: el azul de ITOM
  promedio: "#e07a5f",     // coral, se distingue de las barras
};
const FUENTE = "Segoe UI, Arial, sans-serif";

// Rectángulo con las dos esquinas de arriba redondeadas
function barra(g, x, y, ancho, alto, radio) {
  const r = Math.min(radio, ancho / 2, alto);
  g.beginPath();
  g.moveTo(x, y + alto);
  g.lineTo(x, y + r);
  g.quadraticCurveTo(x, y, x + r, y);
  g.lineTo(x + ancho - r, y);
  g.quadraticCurveTo(x + ancho, y, x + ancho, y + r);
  g.lineTo(x + ancho, y + alto);
  g.closePath();
  g.fill();
}

export function dibujarGrafica(canvas, { barras, promedio }, titulo = "POS defectuosas cada mañana") {
  const W = anchoGrafica(barras.length), H = 260;
  const E = 2; // se dibuja al doble para que se vea nítida
  canvas.width = W * E;
  canvas.height = H * E;
  const g = canvas.getContext("2d");
  g.scale(E, E);
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, W, H);

  const izq = 40, der = 16, arriba = 54, abajo = 34;
  const alto = H - arriba - abajo;
  const ancho = W - izq - der;

  // Marcas "redondas" del eje y (1, 2, 5, 10, 20, 50, ...)
  const mayor = Math.max(5, ...barras.map((b) => b.valor), promedio) * 1.1;
  const base = 10 ** Math.floor(Math.log10(mayor / 5));
  const salto = [1, 2, 5, 10].map((m) => m * base).find((s) => mayor / s <= 5);
  const marcas = Math.ceil(mayor / salto);
  const maximo = salto * marcas;
  const y = (v) => arriba + alto - (v / maximo) * alto;

  // Título y leyenda del promedio
  g.textBaseline = "alphabetic";
  g.fillStyle = COLOR.titulo;
  g.font = `600 15px ${FUENTE}`;
  g.textAlign = "left";
  g.fillText(titulo, izq - 24, 24);
  g.fillStyle = COLOR.texto;
  g.font = `12px ${FUENTE}`;
  g.fillText(`Promedio: ${promedio}`, izq + 4, 43);
  g.strokeStyle = COLOR.promedio;
  g.lineWidth = 1.5;
  g.setLineDash([5, 4]);
  g.beginPath(); g.moveTo(izq - 24, 39); g.lineTo(izq - 2, 39); g.stroke();
  g.setLineDash([]);
  // Si hay meses, la leyenda explica los dos colores
  const esDia = (b) => /^\d/.test(b.etiqueta);
  if (barras.some((b) => !esDia(b))) {
    let x = izq + 4 + g.measureText(`Promedio: ${promedio}`).width + 18;
    for (const [color, texto] of [[COLOR.mes, "Promedio del mes"], [COLOR.barra, "Día"]]) {
      g.fillStyle = color;
      g.fillRect(x, 34, 10, 10);
      g.fillStyle = COLOR.texto;
      g.fillText(texto, x + 15, 43);
      x += 15 + g.measureText(texto).width + 16;
    }
  }

  // Líneas guía y valores del eje y
  g.font = `11px ${FUENTE}`;
  g.textAlign = "right";
  for (let i = 0; i <= marcas; i++) {
    const v = salto * i;
    g.strokeStyle = i === 0 ? COLOR.eje : COLOR.guia;
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(izq, Math.round(y(v)) + 0.5); g.lineTo(W - der, Math.round(y(v)) + 0.5); g.stroke();
    g.fillStyle = COLOR.texto;
    g.fillText(v, izq - 8, y(v) + 4);
  }

  // Barras delgadas con su valor encima y la etiqueta abajo
  const paso = ancho / Math.max(barras.length, 1);
  const anchoBarra = Math.max(8, Math.min(22, paso * 0.5));
  // Etiquetas: el mes con su nombre corto. Si no caben todas, se muestra una de cada tantas (la última siempre)
  const etiqueta = (b) => (esDia(b) ? b.etiqueta : b.etiqueta.slice(0, 3));
  g.font = `11px ${FUENTE}`;
  const masLarga = Math.max(...barras.map((b) => g.measureText(etiqueta(b)).width), 0);
  const cada = Math.max(1, Math.ceil((masLarga + 8) / paso));
  barras.forEach((b, i) => {
    const ultima = i === barras.length - 1;
    const x = izq + i * paso + (paso - anchoBarra) / 2;
    g.fillStyle = ultima ? COLOR.barraHoy : esDia(b) ? COLOR.barra : COLOR.mes;
    barra(g, x, y(b.valor), anchoBarra, y(0) - y(b.valor), 4);
    g.textAlign = "center";
    g.fillStyle = ultima ? COLOR.barraHoy : COLOR.texto;
    g.font = `${ultima ? "600 " : ""}11px ${FUENTE}`;
    g.fillText(b.valor, x + anchoBarra / 2, y(b.valor) - 6);
    if (ultima || (barras.length - 1 - i) % cada === 0) {
      g.fillStyle = COLOR.texto;
      g.font = `11px ${FUENTE}`;
      g.fillText(etiqueta(b), x + anchoBarra / 2, y(0) + 18);
    }
  });

  // Línea del promedio, con su valor al final
  g.strokeStyle = COLOR.promedio;
  g.lineWidth = 1.5;
  g.setLineDash([5, 4]);
  g.beginPath(); g.moveTo(izq, y(promedio)); g.lineTo(W - der, y(promedio)); g.stroke();
  g.setLineDash([]);
}