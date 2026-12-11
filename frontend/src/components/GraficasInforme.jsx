// Piezas visuales de los informes del Portal (tarjetas, gráficas de línea, anillo y barras),
// con el diseño de los informes de Operaciones TI. Todo en SVG, sin librerías.
export const PALETA = ["#173f7a", "#2a9d8f", "#e09f3e", "#7b5ea7", "#d1495b", "#6c7a89", "#4f9bd9", "#9c6644"];
export const FONDOS = { azul: ["#e6efff", "#2f6fd6"], verde: ["#e6f4ec", "#1f9d55"], morado: ["#efe8f8", "#7b5ea7"], naranja: ["#fff0e0", "#e08a2b"], turquesa: ["#e3f4f6", "#0f8a8f"], rosa: ["#fbe7ee", "#d1495b"] };

export const N = (v, d = 0) => (v == null ? "–" : Number(v).toLocaleString("es-CO", { minimumFractionDigits: d, maximumFractionDigits: d }));
export const P = (v) => (v == null ? "–" : `${N(v, Number.isInteger(v) ? 0 : 1)}%`);
// Semáforos del informe: porcentaje (≥90 verde, ≥70 amarillo) y signo de una variación
export const semaforo = (p) => (p == null ? "var(--mu)" : p >= 90 ? "var(--g)" : p >= 70 ? "var(--y)" : "var(--r)");
export const colorSigno = (v, mejor = 1) => (!v || !mejor ? "var(--mu)" : v * mejor > 0 ? "var(--g)" : "var(--r)");

// Chip de variación: ▲ +3 / ▼ 2 / = ; mejor = 1 si subir es bueno, -1 si bajar es bueno
export function Chip({ v, mejor = 1, unidad = "", d = 0 }) {
  if (v == null) return null;
  const r = Math.round(v * 10 ** d) / 10 ** d;
  return (
    <span className="chip" style={{ color: colorSigno(r, mejor) }}>
      {r > 0 ? "▲ +" : r < 0 ? "▼ " : "= "}{N(Math.abs(r), d)}{unidad}
    </span>
  );
}

// Mini tendencia para las tarjetas
export function Mini({ valores, color }) {
  const v = valores.filter((x) => x != null);
  if (v.length < 2) return <span className="spk" />;
  const W = 96, H = 24, mn = Math.min(...v), mx = Math.max(...v);
  const x = (i) => 4 + ((W - 8) * i) / (v.length - 1), y = (a) => (mx === mn ? H / 2 : 4 + (H - 8) * (1 - (a - mn) / (mx - mn)));
  return (
    <svg className="spk" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <polyline fill="none" stroke={color} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" points={v.map((a, i) => `${x(i)},${y(a)}`).join(" ")} />
      <circle cx={x(v.length - 1)} cy={y(v[v.length - 1])} r="2.6" fill={color} />
    </svg>
  );
}

// Tarjeta de indicador con franja de color: cifra, texto, cifra secundaria y variaciones frente al período anterior
export function Tarjeta({ titulo, valor, texto, valor2, texto2, color2, fondo = "azul", serie, variaciones = [], anterior, sinDatos }) {
  const [pc, ac] = FONDOS[fondo];
  return (
    <div className={`cd${sinDatos ? " sin" : ""}`} style={{ "--pc": pc, "--ac": ac }}>
      <h4>{titulo}</h4>
      <div className="n">{valor}{serie && <Mini valores={serie} color={ac} />}</div>
      <div className="l">{texto}</div>
      {valor2 != null && <div className="p" style={{ color: color2 ?? "var(--fg)" }}>{valor2}</div>}
      {valor2 != null && <div className="l">{texto2}</div>}
      <div className="d">
        {variaciones.filter((x) => x && x.v != null).map((x) => (
          <div key={x.texto}><Chip {...x} /> {x.texto}</div>
        ))}
        {variaciones.some((x) => x && x.v != null) && <span className="suave">vs {anterior}</span>}
      </div>
    </div>
  );
}

// Fila de cifras pequeñas con franja superior
const ORDEN = ["azul", "verde", "morado", "naranja", "turquesa", "rosa"];
export const Cifras = ({ items }) => (
  <div className="k">
    {items.map(([v, t, c], i) => {
      const [pc, ac] = FONDOS[ORDEN[i % ORDEN.length]];
      return <div key={t} style={{ "--pc": pc, "--ac": ac }}><b style={c ? { color: c } : undefined}>{v}</b><span>{t}</span></div>;
    })}
  </div>
);

// Gráfica de línea con área degradada, valor actual y variación frente al punto anterior
let idGrad = 0;
export function Linea({ titulo, puntos, color = "#173f7a", formato = (v) => N(v, 1), unidad = "", mejor = 1, min, max }) {
  const pts = puntos.filter((p) => p[1] != null);
  if (pts.length < 2) {
    return <figure><figcaption>{titulo}</figcaption><p className="sin-grafica">Aún no hay suficientes períodos con datos.</p></figure>;
  }
  const W = 300, H = 150, L = 38, R = 40, T = 10, B = 20, iw = W - L - R, ih = H - T - B;
  const vals = pts.map((p) => p[1]);
  let lo = min ?? Math.min(...vals), hi = max ?? Math.max(...vals);
  if (min == null) lo = Math.max(0, lo - (hi - lo) * 0.25 - 1);
  if (max == null) hi = unidad === "%" ? Math.min(100, hi + (hi - lo) * 0.15 + 1) : hi + (hi - lo) * 0.15 + 1;
  if (min == null && max == null && unidad !== "%") {
    // Conteos: eje desde 0 con pasos redondos
    const bruto = Math.max(...vals) / 4 || 1, mag = 10 ** Math.floor(Math.log10(bruto));
    const pasoN = [1, 2, 5, 10].map((m) => m * mag).find((m) => m >= bruto);
    lo = 0; hi = pasoN * 4;
  }
  const paso = (hi - lo) / 4;
  const x = (i) => L + (iw * i) / (pts.length - 1), y = (v) => T + ih * (1 - (v - lo) / (hi - lo));
  const id = `grad${++idGrad}`;
  const ult = pts[pts.length - 1], pen = pts[pts.length - 2], dif = ult[1] - pen[1];
  const linea = pts.map((p, i) => `${x(i)},${y(p[1])}`);
  return (
    <figure>
      <figcaption>{titulo}</figcaption>
      <div className="fhd">
        <b>{formato(ult[1])}{unidad}</b><span className="fl">{ult[0]}</span>
        <Chip v={dif} mejor={mejor} unidad={unidad === "%" ? " pp" : ""} d={unidad === "%" ? 1 : 0} />
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={titulo}>
        <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".28" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
        {[0, 1, 2, 3, 4].map((k) => {
          const g = lo + paso * k;
          return (
            <g key={k}>
              <line className="gl" x1={L} x2={W - R} y1={y(g)} y2={y(g)} />
              <text className="ax" x={L - 5} y={y(g) + 3} textAnchor="end">{formato(g)}{unidad}</text>
            </g>
          );
        })}
        {pts.map((p, i) => ((pts.length - 1 - i) % (pts.length > 5 ? 2 : 1) === 0) && <text key={i} className="ax" x={x(i)} y={H - 5} textAnchor="middle">{p[0]}</text>)}
        <path d={`M${x(0)},${y(lo)}L${linea.join("L")}L${x(pts.length - 1)},${y(lo)}Z`} fill={`url(#${id})`} />
        <polyline fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" points={linea.join(" ")} />
        {pts.map((p, i) => (
          <circle key={i} cx={x(i)} cy={y(p[1])} r={i === pts.length - 1 ? 4 : 2.6} fill={color} stroke="#fff" strokeWidth="1.5">
            <title>{p[0]}: {formato(p[1])}{unidad}</title>
          </circle>
        ))}
        <text className="vl" x={x(pts.length - 1) + 6} y={y(ult[1]) + 3}>{formato(ult[1])}{unidad}</text>
      </svg>
    </figure>
  );
}

// Anillo de participación con el total al centro y su leyenda
export function Anillo({ filas, unidad = "casos", dif }) {
  const t = filas.reduce((s, f) => s + (f[1] || 0), 0);
  if (!t) return <p className="sin-grafica">Sin datos.</p>;
  const cx = 95, cy = 95, R = 88, r0 = 58;
  const pto = (rr, a) => `${(cx + rr * Math.cos(a)).toFixed(2)} ${(cy + rr * Math.sin(a)).toFixed(2)}`;
  let a = -Math.PI / 2;
  const trozos = filas.map((f, i) => {
    const fr = (f[1] || 0) / t, col = PALETA[i % PALETA.length];
    if (fr <= 0) return null;
    const titulo = <title>{f[0]}: {N(f[1])} {unidad} ({N(fr * 100, 1)}%)</title>;
    if (fr > 0.9999) return <path key={i} fill={col} fillRule="evenodd" d={`M${cx - R} ${cy}a${R} ${R} 0 1 0 ${2 * R} 0a${R} ${R} 0 1 0 ${-2 * R} 0M${cx - r0} ${cy}a${r0} ${r0} 0 1 0 ${2 * r0} 0a${r0} ${r0} 0 1 0 ${-2 * r0} 0`}>{titulo}</path>;
    const b = a + fr * 2 * Math.PI, lg = fr > 0.5 ? 1 : 0;
    const d = `M${pto(R, a)}A${R} ${R} 0 ${lg} 1 ${pto(R, b)}L${pto(r0, b)}A${r0} ${r0} 0 ${lg} 0 ${pto(r0, a)}Z`;
    a = b;
    return <path key={i} fill={col} d={d}>{titulo}</path>;
  });
  return (
    <div className="dnw">
      <svg className="dn" viewBox="0 0 190 190" role="img">
        {trozos}
        {dif != null && <text className="t3" x={cx} y={cy - 24} textAnchor="middle" style={{ fill: dif > 0 ? "var(--r)" : dif < 0 ? "var(--g)" : "var(--mu)" }}>{dif > 0 ? "▲ +" : dif < 0 ? "▼ " : "= "}{N(Math.abs(dif))}</text>}
        <text className="t1" x={cx} y={cy + 4} textAnchor="middle">{N(t)}</text>
        <text className="t2" x={cx} y={cy + 20} textAnchor="middle">{unidad}</text>
      </svg>
      <div className="dlg">
        {filas.map((f, i) => (
          <div key={f[0]}><i style={{ background: PALETA[i % PALETA.length] }} /><span>{f[0]}</span><b>{N(f[1])}</b><em>{N(((f[1] || 0) / t) * 100, 1)}%</em></div>
        ))}
      </div>
    </div>
  );
}

// Barras período anterior (gris) vs actual (color) por fila, con la diferencia a la derecha
export function BarrasComparadas({ filas, anterior, actual, mejor = -1 }) {
  const mx = Math.max(1, ...filas.flatMap((f) => [f[1] || 0, f[2] || 0]));
  const dif = (d) => (d == null ? "–" : `${d > 0 ? "+" : ""}${N(d)}`);
  const tA = filas.some((f) => f[1] != null) ? filas.reduce((s, f) => s + (f[1] || 0), 0) : null;
  const tC = filas.reduce((s, f) => s + (f[2] || 0), 0);
  return (
    <div>
      <div className="pk"><span><i style={{ background: "var(--ln)" }} />{anterior}</span><span><i style={{ background: "linear-gradient(90deg,#173f7a,#2a9d8f,#e09f3e,#7b5ea7)" }} />{actual}</span></div>
      <div className="pb">
        {filas.map((f, i) => {
          const d = f[1] != null ? f[2] - f[1] : null;
          return (
            <div key={f[0]}>
              <span>{f[0]}</span>
              <div className="bs">
                <span>{f[1] != null ? <><i className="a" style={{ width: `${(f[1] / mx) * 85}%` }} />{N(f[1])}</> : "Sin dato"}</span>
                <span><i style={{ width: `${(f[2] / mx) * 85}%`, background: PALETA[i % PALETA.length] }} />{N(f[2])}</span>
              </div>
              <span className="df" style={{ color: colorSigno(d, mejor) }}>{dif(d)}</span>
            </div>
          );
        })}
        <div className="pb-total">
          <b>Total</b>
          <div className="bs"><span>{tA != null ? `${N(tA)} ${anterior.toLowerCase()}` : "Sin dato anterior"}</span><span>{N(tC)} {actual.toLowerCase()}</span></div>
          <span className="df" style={{ color: colorSigno(tA != null ? tC - tA : null, mejor) }}>{dif(tA != null ? tC - tA : null)}</span>
        </div>
      </div>
    </div>
  );
}

// Barra corta dentro de una celda de tabla
export const BarraDato = ({ v, max, color, texto }) => (
  <span className="db"><i style={{ width: Math.max(3, ((v || 0) / (max || 1)) * 60), background: color }} /><b>{texto}</b></span>
);

// Barras horizontales simples (una serie)
export const Barras = ({ filas, color = "#173f7a" }) => {
  const mx = Math.max(1, ...filas.map((f) => f[1] || 0));
  return (
    <div className="hb">
      {filas.map((f) => <div key={f[0]}><span>{f[0]}</span><i style={{ width: `${((f[1] || 0) / mx) * 100}%`, background: color }} /><em>{N(f[1])}</em></div>)}
    </div>
  );
};
