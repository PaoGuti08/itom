import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { useSesion } from "../sesion.jsx";
import cabeza from "../assets/robot-cabeza.png";

export default function CambiarPassword() {
  const [actual, setActual] = useState("");
  const [nueva, setNueva] = useState("");
  const [confirmar, setConfirmar] = useState("");
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);
  const { usuario, iniciar, cerrar } = useSesion();
  const navigate = useNavigate();

  // Las mismas reglas que valida el backend
  const reglas = [
    ["Mínimo 8 caracteres", nueva.length >= 8],
    ["Al menos una mayúscula", /[A-Z]/.test(nueva)],
    ["Al menos un número", /[0-9]/.test(nueva)],
    ["Las dos contraseñas coinciden", nueva !== "" && nueva === confirmar],
  ];

  async function enviar(e) {
    e.preventDefault();
    setError("");
    if (reglas.some(([, ok]) => !ok)) {
      setError("La nueva contraseña no cumple todas las reglas");
      return;
    }
    setCargando(true);
    try {
      const r = await api("/auth/cambiar-password", { metodo: "POST", datos: { actual, nueva } });
      iniciar(r.token, { ...usuario, debeCambiarPassword: false });
      navigate("/");
    } catch (err) {
      setError(err.message);
    } finally {
      setCargando(false);
    }
  }

  return (
    <div className="centrado">
      <form className="tarjeta login-form" onSubmit={enviar}>
        <img src={cabeza} alt="" className="robot-mini" />
        <h1>Cambia tu contraseña</h1>
        <p className="suave">
          {usuario.debeCambiarPassword
            ? "Estás usando una contraseña temporal. Crea una propia para continuar."
            : "Crea una contraseña nueva."}
        </p>

        <label>
          Contraseña actual
          <input type="password" value={actual} onChange={(e) => setActual(e.target.value)}
            autoComplete="current-password" required />
        </label>
        <label>
          Nueva contraseña
          <input type="password" value={nueva} onChange={(e) => setNueva(e.target.value)}
            autoComplete="new-password" required />
        </label>
        <label>
          Confirmar nueva contraseña
          <input type="password" value={confirmar} onChange={(e) => setConfirmar(e.target.value)}
            autoComplete="new-password" required />
        </label>

        <ul className="reglas">
          {reglas.map(([texto, ok]) => (
            <li key={texto} className={ok ? "ok" : ""}>{ok ? "✓" : "•"} {texto}</li>
          ))}
        </ul>

        {error && <p className="error">{error}</p>}
        <button disabled={cargando}>{cargando ? "Guardando..." : "Guardar contraseña"}</button>
        <button type="button" className="enlace" onClick={cerrar}>Cerrar sesión</button>
      </form>
    </div>
  );
}