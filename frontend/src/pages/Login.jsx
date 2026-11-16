import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { useSesion } from "../sesion.jsx";
import banner from "../assets/robot-banner-itom.png";
import CampoClave from "../components/CampoClave.jsx";

export default function Login() {
  const [correo, setCorreo] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);
  const { iniciar } = useSesion();
  const navigate = useNavigate();

  async function enviar(e) {
    e.preventDefault();
    setError("");
    setCargando(true);
    try {
      const r = await api("/auth/login", { metodo: "POST", datos: { correo, password } });
      iniciar(r.token, r.usuario);
      navigate(r.usuario.debeCambiarPassword ? "/cambiar-password" : "/");
    } catch (err) {
      setError(err.message);
    } finally {
      setCargando(false);
    }
  }

  return (
    <div className="login">
      <div className="login-arte">
        <img src={banner} alt="Robot de ITOM" />
      </div>
      <form className="tarjeta login-form" onSubmit={enviar}>
        <h1>Iniciar sesión</h1>
        <p className="suave">Gestión de activos de Operaciones de TI</p>

        <label>
          Correo
          <input type="email" value={correo} onChange={(e) => setCorreo(e.target.value)}
            autoComplete="username" required autoFocus />
        </label>
        <label>
          Contraseña
          <CampoClave value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        </label>

        {error && <p className="error">{error}</p>}
        <button disabled={cargando}>{cargando ? "Ingresando..." : "Ingresar"}</button>
        <p className="otra-opcion"><Link to="/invitado">Ingresar como invitado</Link></p>
      </form>
    </div>
  );
}