// Dibuja la gráfica "POS defectuosas cada mañana" en un canvas.
// La imagen se envía con el informe de la mañana.
// Tonos pastel aleatorios: cada vez que se dibuja, el primer tono es al azar y los siguientes
// se separan 137,5° en el círculo de color, para que dos barras vecinas nunca se parezcan.
// Poca saturación y mucha luz = pastel. El borde es el mismo tono, un poco más oscuro.
function coloresPastel(cuantos) {
  const inicio = Math.random() * 360;
  return Array.from({ length: cuantos }, (_, i) => {
    const tono = (inicio + i * 137.5) % 360;
    return { relleno: `hsl(${tono}, 45%, 84%)`, borde: `hsl(${tono}, 30%, 68%)` };
  });
}

export function dibujarGrafica(canvas, { barras, promedio }) {
  const W = 1800, H = 640, izq = 80, der = 30, arriba = 60, abajo = 110;
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d");
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, W, H);

  const alto = H - arriba - abajo;
  const ancho = W - izq - der;
  // Marcas "redondas" del eje y (1, 2, 5, 10, 20, 50, ...)
  const mayor = Math.max(5, ...barras.map((b) => b.valor), promedio) * 1.1;
  const base = 10 ** Math.floor(Math.log10(mayor / 5));
  const salto = [1, 2, 5, 10].map((m) => m * base).find((s) => mayor / s <= 6);
  const marcas = Math.ceil(mayor / salto);
  const maximo = salto * marcas;
  const y = (v) => arriba + alto - (v / maximo) * alto;

  g.fillStyle = "#000";
  g.font = "26px Arial";
  g.textAlign = "center";
  g.fillText("POS defectuosas cada mañana", W / 2, 34);

  // Eje y con 5 marcas
  g.font = "18px Arial";
  g.textAlign = "right";
  g.strokeStyle = "#e5e5e5";
  for (let i = 0; i <= marcas; i++) {
    const v = salto * i;
    g.fillText(v, izq - 10, y(v) + 6);
    g.beginPath(); g.moveTo(izq, y(v)); g.lineTo(W - der, y(v)); g.stroke();
  }
  g.save();
  g.translate(22, arriba + alto / 2);
  g.rotate(-Math.PI / 2);
  g.textAlign = "center";
  g.fillText("POS defectuosas", 0, 0);
  g.restore();

  // Barras con su valor encima y la etiqueta inclinada abajo
  const paso = ancho / Math.max(barras.length, 1);
  // Ancho máximo: con pocos días las barras quedan delgadas; con muchos se reparten el espacio
  const anchoBarra = Math.min(paso * 0.75, 110);
  const colores = coloresPastel(barras.length);
  barras.forEach((b, i) => {
    const x = izq + i * paso + (paso - anchoBarra) / 2;
    g.fillStyle = colores[i].relleno;
    g.fillRect(x, y(b.valor), anchoBarra, y(0) - y(b.valor));
    g.strokeStyle = colores[i].borde;
    g.strokeRect(x, y(b.valor), anchoBarra, y(0) - y(b.valor));
    g.fillStyle = "#000";
    g.textAlign = "center";
    g.font = "16px Arial";
    g.fillText(b.valor, x + anchoBarra / 2, y(b.valor) - 6);
    g.save();
    g.translate(x + anchoBarra / 2, y(0) + 14);
    g.rotate(-Math.PI / 4);
    g.textAlign = "right";
    g.font = "17px Arial";
    g.fillText(b.etiqueta, 0, 8);
    g.restore();
  });

  // Ejes y línea del promedio
  g.strokeStyle = "#000";
  g.strokeRect(izq, arriba, ancho, alto);
  g.strokeStyle = "#3b5bdb";
  g.setLineDash([12, 8]);
  g.lineWidth = 3;
  g.beginPath(); g.moveTo(izq, y(promedio)); g.lineTo(W - der, y(promedio)); g.stroke();
  g.setLineDash([]);
  g.lineWidth = 1;
  g.fillStyle = "#3b5bdb";
  g.font = "bold 20px Arial";
  g.textAlign = "center";
  g.fillText(`Promedio = ${promedio}`, W / 2, arriba + 24);
}