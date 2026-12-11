import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, subirPdf } from "../api.js";
import { CON_DESTINO, MOVIMIENTOS, MOVIMIENTOS_POR_ESTADO, destinoParaEnviar, hoy, ubicacion } from "../formato.js";
import Encabezado from "../components/Encabezado.jsx";
import EstadoActivo from "../components/EstadoActivo.jsx";
import SelectorDestino from "../components/SelectorDestino.jsx";

export default function RegistrarMovimiento() {
  const { id } = useParams();
  const [activo, setActivo] = useState(null);
  const [sedes, setSedes] = useState([]);
  const [regionales, setRegionales] = useState([]);
  const [tipo, setTipo] = useState("");
  const [destino, setDestino] = useState({});
  const [fecha, setFecha] = useState(hoy());
  const [ticket, setTicket] = useState("");
  const [observaciones, setObservaciones] = useState("");
  const [acta, setActa] = useState(null);
  const [sinActa, setSinActa] = useState(false); // el movimiento quedó, pero el acta no se pudo subir
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    Promise.all([api(`/activos/${id}`), api("/catalogos/sedes"), api("/catalogos/regionales")])
      .then(([a, s, r]) => {
        setActivo(a);
        setSedes(s);
        setRegionales(r);
        const posibles = MOVIMIENTOS_POR_ESTADO[a.estado];
        if (posibles.length) elegirTipo(posibles[0]);
      })
      .catch((err) => setError(err.message));
  }, [id]);

  // La asignación es a una tienda o a una persona; los demás pueden ir también a una sede
  const tiposDestino = tipo === "asignacion" ? ["tienda", "rodamiento"] : ["sede", "tienda", "rodamiento"];

  function elegirTipo(nuevo) {
    setTipo(nuevo);
    setDestino(nuevo === "asignacion" ? { tienda: true } : {});
  }

  async function guardar(e) {
    e.preventDefault();
    setError("");
    const conDestino = CON_DESTINO.includes(tipo);
    if (conDestino && destino.tienda && !destino.tiendaId) {
      setError("Seleccione la tienda de la lista");
      return;
    }
    setGuardando(true);
    try {
      const mov = await api(`/activos/${id}/movimientos`, {
        metodo: "POST",
        datos: { tipo, fecha, ticket, observaciones, ...(conDestino && { destino: destinoParaEnviar(destino) }) },
      });
      // El acta se sube después de guardar el movimiento; si falla, el movimiento ya quedó y se puede adjuntar desde la ficha
      if (acta) {
        try {
          await subirPdf(`/activos/${id}/movimientos/${mov.id}/acta`, acta);
        } catch (err) {
          setError(`El movimiento quedó registrado, pero el acta no se subió: ${err.message}. Adjúntala desde la ficha del activo.`);
          setSinActa(true);
          return;
        }
      }
      navigate(-1); // vuelve a la ficha, que se carga de nuevo con el movimiento
    } catch (err) {
      setError(err.message);
    } finally {
      setGuardando(false);
    }
  }

  if (!activo) {
    return (
      <>
        <Encabezado />
        <main className="contenido">{error ? <p className="error">{error}</p> : <p className="suave">Cargando...</p>}</main>
      </>
    );
  }

  const posibles = MOVIMIENTOS_POR_ESTADO[activo.estado];

  return (
    <>
      <Encabezado />
      <main className="contenido">
        <button className="volver enlace" onClick={() => navigate(-1)}>← Volver</button>
        <h1>Registrar movimiento</h1>
        <p className="suave">
          <span className="mono">{activo.serial}</span> · {activo.modelo.tipo.nombre} · {ubicacion(activo)}{" "}
          <EstadoActivo estado={activo.estado} />
        </p>

        {posibles.length === 0 ? (
          <p className="suave">Este activo está retirado y no admite más movimientos.</p>
        ) : (
          <form className="tarjeta formulario" onSubmit={guardar}>
            <div className="fila">
              <label>
                Tipo de movimiento
                <select value={tipo} onChange={(e) => elegirTipo(e.target.value)}>
                  {posibles.map((t) => <option key={t} value={t}>{MOVIMIENTOS[t]}</option>)}
                </select>
              </label>
              <label>
                Fecha
                <input type="date" value={fecha} max={hoy()} onChange={(e) => setFecha(e.target.value)} required />
              </label>
            </div>

            {CON_DESTINO.includes(tipo) && (
              <SelectorDestino
                key={tipo}
                tipos={tiposDestino}
                sedes={sedes}
                regionales={regionales}
                valor={destino}
                onChange={setDestino}
              />
            )}

            <div className="fila">
              <label>
                Ticket
                <input value={ticket} onChange={(e) => setTicket(e.target.value)} placeholder="REQ-..." required />
              </label>
              <label>
                Observaciones
                <input value={observaciones} onChange={(e) => setObservaciones(e.target.value)} />
              </label>
            </div>

            <label>
              Acta de entrega firmada (PDF, opcional; también se puede adjuntar después desde la ficha)
              <input type="file" accept="application/pdf" onChange={(e) => setActa(e.target.files[0] ?? null)} />
            </label>

            {error && <p className="error">{error}</p>}
            {sinActa
              ? <button type="button" onClick={() => navigate(-1)}>Ir a la ficha del activo</button>
              : <button disabled={guardando}>{guardando ? "Guardando..." : "Registrar movimiento"}</button>}
          </form>
        )}
      </main>
    </>
  );
}