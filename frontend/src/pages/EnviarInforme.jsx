import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import { dibujarGrafica } from "../lib/grafica.js";
import Encabezado from "../components/Encabezado.jsx";

const cuando = (v) => new Date(v).toLocaleString("es-CO", { dateStyle: "short", timeStyle: "short" });
const escapar = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export default function EnviarInforme() {
  const [cortes, setCortes] = useState([]);
  const [corteId, setCorteId] = useState("");
  const [datos, setDatos] = useState(null);
  const [saludo, setSaludo] = useState("");
  const [imagen, setImagen] = useState(null);
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const lienzo = useRef(null);

  // Lista de cortes; se elige el último
  useEffect(() => {
    api("/pos/cortes")
      .then((c) => {
        setCortes(c);
        if (c.length) setCorteId(String(c[0].id));
      })
      .catch((err) => setError(err.message));
  }, []);

  function cargar(id) {
    setDatos(null);
    setError("");
    api(`/pos/correo/${id}`)
      .then((d) => {
        setDatos(d);
        setSaludo(d.envio ? d.envio.saludo : d.saludo); // si ya se envió, se ve tal como salió
      })
      .catch((err) => setError(err.message));
  }
  useEffect(() => {
    if (!corteId) return;
    setAviso("");
    cargar(corteId);
  }, [corteId]);

  // La gráfica se dibuja en el canvas y se pasa a imagen (se ve en la vista previa y se envía)
  useEffect(() => {
    if (datos?.grafica && lienzo.current) {
      dibujarGrafica(lienzo.current, datos.grafica);
      setImagen(lienzo.current.toDataURL("image/png"));
    } else {
      setImagen(null);
    }
  }, [datos]);

  async function enviar() {
    const d = datos.destinatarios;
    const ok = window.confirm(
      `Se enviará "${datos.asunto}" a ${d.total} persona(s): ${d.analistas} analista(s), ${d.coordinadores} coordinador(es) y ${d.subgerencia} de subgerencia.\n\n¿Enviar ahora?`,
    );
    if (!ok) return;
    setEnviando(true);
    setError("");
    try {
      const r = await api(`/pos/correo/${corteId}/enviar`, { metodo: "POST", datos: { saludo, imagen } });
      setAviso(r.mensaje);
      cargar(corteId); // para mostrar que ya se envió
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  }

  // Vista previa: el mismo correo que se envía, con el saludo y la gráfica en su lugar
  const vista = datos
    ? datos.html.replace("%%SALUDO%%", escapar(saludo)).replace("cid:grafica-pos", imagen ?? "")
    : "";
  const enviado = datos?.envio;

  return (
    <>
      <Encabezado />
      <main className="contenido">
        <Link to="/pos" className="volver">← POS en falla</Link>
        <h1>Enviar informe</h1>
        <p className="suave">
          El primer corte del día envía el informe de la mañana; los siguientes, el de la tarde, como respuesta al de la mañana.
          Le llega a todos los analistas, coordinadores y subgerencia, también a los inactivos temporalmente; no a los inactivos definitivamente.
        </p>

        {cortes.length === 0 && !error && <p className="suave">Aún no se ha cargado ningún corte.</p>}
        {cortes.length > 0 && (
          <div className="formulario tarjeta correo-opciones">
            <label>
              Corte
              <select value={corteId} onChange={(e) => setCorteId(e.target.value)}>
                {cortes.map((c) => (
                  <option key={c.id} value={c.id}>{cuando(c.fechaHora)} · {c.enFalla} en falla</option>
                ))}
              </select>
            </label>
            {datos && !enviado && (
              <label>
                Saludo
                <textarea rows={2} maxLength={300} value={saludo} onChange={(e) => setSaludo(e.target.value)} />
              </label>
            )}
          </div>
        )}

        {error && <p className="error">{error}</p>}
        {aviso && <p className="aviso-ok">{aviso}</p>}

        {datos && (
          <>
            {datos.tiendasSinPuestos > 0 && (
              <p className="aviso-incompleto">
                {datos.tiendasSinPuestos} tienda(s) activas no tienen puestos POS, así que el % inoperativo puede quedar alto.{" "}
                <Link to="/pos/bct">Carga el maestro de BCT</Link>.
              </p>
            )}
            <div className="acciones-correo">
              <span>
                <strong>{datos.tipo === "manana" ? "Informe de la mañana" : "Informe de la tarde"}</strong>
                <small className="suave"> · Asunto: {datos.asunto} · Para: {datos.destinatarios.total} persona(s)</small>
              </span>
              {enviado ? (
                <span className="estado estado-asignado">
                  Enviado el {cuando(enviado.enviadoEn)} por {enviado.enviadoPor.nombre} a {enviado.destinatarios} persona(s)
                </span>
              ) : (
                <button type="button" onClick={enviar} disabled={enviando || datos.destinatarios.total === 0 || (datos.grafica && !imagen)}>
                  {enviando ? "Enviando…" : "Enviar informe"}
                </button>
              )}
            </div>
          </>
        )}

        {/* La gráfica se dibuja aquí; en pantalla se ve dentro de la vista previa */}
        <canvas ref={lienzo} hidden />

        {datos && <section className="tarjeta vista-correo" dangerouslySetInnerHTML={{ __html: vista }} />}
      </main>
    </>
  );
}