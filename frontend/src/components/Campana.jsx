import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api.js";

const CADA = 60000; // revisa si hay notificaciones nuevas cada minuto

export default function Campana() {
  const [datos, setDatos] = useState({ sinLeer: 0, lista: [] });
  const [abierta, setAbierta] = useState(false);
  const navigate = useNavigate();

  function cargar() {
    api("/notificaciones").then(setDatos).catch(() => {});
  }

  useEffect(() => {
    cargar();
    const reloj = setInterval(cargar, CADA);
    return () => clearInterval(reloj);
  }, []);

  async function abrir(n) {
    setAbierta(false);
    if (!n.leida) await api("/notificaciones/leidas", { metodo: "POST", datos: { id: n.id } }).catch(() => {});
    cargar();
    if (n.enlace) navigate(n.enlace);
  }

  async function leerTodas() {
    await api("/notificaciones/leidas", { metodo: "POST", datos: {} }).catch(() => {});
    cargar();
  }

  return (
    <div className="campana">
      <button
        className="icono"
        onClick={() => setAbierta(!abierta)}
        aria-label={`Notificaciones${datos.sinLeer ? `: ${datos.sinLeer} sin leer` : ""}`}
        title="Notificaciones"
      >
        <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {datos.sinLeer > 0 && <span className="contador">{datos.sinLeer > 99 ? "99+" : datos.sinLeer}</span>}
      </button>
      {abierta && (
        <div className="panel">
          <div className="panel-cabeza">
            <strong>Notificaciones</strong>
            {datos.sinLeer > 0 && <button className="enlace" onClick={leerTodas}>Marcar todas como leídas</button>}
          </div>
          {datos.lista.length === 0 && <p className="suave">No tienes notificaciones.</p>}
          <ul>
            {datos.lista.map((n) => (
              <li key={n.id} className={n.leida ? "" : "nueva"}>
                <button onClick={() => abrir(n)}>
                  <strong>{n.titulo}</strong>
                  <span>{n.mensaje}</span>
                  <small>{new Date(n.creadaEn).toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" })}</small>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}