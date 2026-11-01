import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { useSesion } from "../sesion.jsx";
import banner from "../assets/robot-banner-itom.png";

const ESPERA = 60; // segundos antes de poder pedir otro código (igual que el backend)

// Ingreso sin contraseña: el invitado escribe su correo y luego el código que le llega
export default function IngresoInvitado() {
  const [correo, setCorreo] = useState("");
  const [codigo, setCodigo] = useState("");
  const [enviado, setEnviado] = useState(false);
  const [espera, setEspera] = useState(0);
  const [mensaje, setMensaje] = useState("");
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);
  const { iniciar } = useSesion();
  const navigate = useNavigate();

  // Cuenta regresiva para "Reenviar código"
  useEffect(() => {
    if (espera <= 0) return;
    const t = setTimeout(() => setEspera(espera - 1), 1000);
    return () => clearTimeout(t);
  }, [espera]);

  async function pedirCodigo(e) {
    e?.preventDefault();
    setError("");
    setCargando(true);
    try {
      const r = await api("/auth/invitado/codigo", { metodo: "POST", datos: { correo } });
      setMensaje(r.mensaje);
      setEnviado(true);
      setEspera(ESPERA);
    } catch (err) {
      setError(err.message);
    } finally {
      setCargando(false);
    }
  }

  async function ingresar(e) {
    e.preventDefault();
    setError("");
    setCargando(true);
    try {
      const r = await api("/auth/invitado/ingresar", { metodo: "POST", datos: { correo, codigo } });
      iniciar(r.token, r.usuario);
      navigate("/");
    } catch (err) {
      setError(err.message);
      setCargando(false);
    }
  }

  function cambiarCorreo() {
    setEnviado(false);
    setCodigo("");
    setMensaje("");
    setError("");
  }

  return (
    <div className="login">
      <div className="login-arte">
        <img src={banner} alt="Robot de ITOM" />
      </div>
      {!enviado ? (
        <form className="tarjeta login-form" onSubmit={pedirCodigo}>
          <h1>Ingreso de invitados</h1>
          <p className="suave">Escribe el correo con el que te autorizaron. Te enviaremos un código de 6 dígitos.</p>
          <label>
            Correo
            <input type="email" value={correo} onChange={(e) => setCorreo(e.target.value)}
              autoComplete="email" required autoFocus />
          </label>
          {error && <p className="error">{error}</p>}
          <button disabled={cargando}>{cargando ? "Enviando..." : "Enviar código"}</button>
          <p className="suave otra-opcion"><Link to="/login">Volver al inicio de sesión</Link></p>
        </form>
      ) : (
        <form className="tarjeta login-form" onSubmit={ingresar}>
          <h1>Revisa tu correo</h1>
          <p className="suave">{mensaje} El código vence en 10 minutos.</p>
          <p className="correo-elegido">
            <strong>{correo}</strong>
            <button type="button" className="enlace" onClick={cambiarCorreo}>Cambiar</button>
          </p>
          <label>
            Código
            <input
              className="codigo" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
              pattern="\d{6}" title="Los 6 dígitos del código" required autoFocus
              value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ""))}
            />
          </label>
          {error && <p className="error">{error}</p>}
          <button disabled={cargando}>{cargando ? "Ingresando..." : "Ingresar"}</button>
          <button type="button" className="enlace" disabled={espera > 0 || cargando} onClick={pedirCodigo}>
            {espera > 0 ? `Reenviar código en ${espera} s` : "Reenviar código"}
          </button>
        </form>
      )}
    </div>
  );
}