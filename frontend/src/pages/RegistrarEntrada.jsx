import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { destinoParaEnviar, hoy } from "../formato.js";
import Encabezado from "../components/Encabezado.jsx";
import SelectorDestino from "../components/SelectorDestino.jsx";

const VACIO = {
  modeloId: "", serial: "", imei: "", activoFijo: "", fecha: hoy(),
  fechaCompra: "", finGarantia: "", finLeasing: "", ticket: "", observaciones: "",
};

export default function RegistrarEntrada() {
  const [modelos, setModelos] = useState([]);
  const [regionales, setRegionales] = useState([]);
  const [sedes, setSedes] = useState([]);
  const [regionalId, setRegionalId] = useState("");
  const [destino, setDestino] = useState({});
  const [datos, setDatos] = useState(VACIO);
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const navigate = useNavigate();

  // Cargar las listas del formulario
  useEffect(() => {
    Promise.all([api("/catalogos/modelos"), api("/catalogos/regionales"), api("/catalogos/sedes")])
      .then(([m, r, s]) => {
        setModelos(m);
        setRegionales(r);
        setSedes(s);
        if (r.length) elegirRegional(r[0].id, s);
      })
      .catch((err) => setError(err.message));
  }, []);

  // Al cambiar de regional, el destino por defecto es su CEDI
  function elegirRegional(id, todas = sedes) {
    setRegionalId(id);
    const cedi = todas.find((s) => s.regionalId === id && s.tipo === "cedi");
    setDestino(cedi ? { sedeId: cedi.id } : {});
  }

  const cambiar = (campo) => (e) => setDatos({ ...datos, [campo]: e.target.value });
  const sedesRegional = sedes.filter((s) => s.regionalId === regionalId);

  async function guardar(e) {
    e.preventDefault();
    setError("");
    if (destino.tienda && !destino.tiendaId) {
      setError("Seleccione la tienda de la lista");
      return;
    }
    setGuardando(true);
    try {
      const r = await api("/activos", {
        metodo: "POST",
        datos: { ...datos, modeloId: Number(datos.modeloId), destino: destinoParaEnviar(destino) },
      });
      navigate(`/activos/${r.id}`, { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setGuardando(false);
    }
  }

  return (
    <>
      <Encabezado />
      <main className="contenido">
        <Link to="/activos" className="volver">← Consultar activo</Link>
        <h1>Registrar entrada</h1>
        <p className="suave">Los activos llegan al CEDI de la regional. Si llegan directo a una tienda, elige la tienda.</p>

        <form className="tarjeta formulario" onSubmit={guardar}>
          <section>
            <h2>Equipo</h2>
            <label>
              Modelo
              <select value={datos.modeloId} onChange={cambiar("modeloId")} required>
                <option value="">Seleccione...</option>
                {modelos.map((m) => (
                  <option key={m.id} value={m.id}>{m.tipo.nombre} · {m.descripcion || m.modelo}</option>
                ))}
              </select>
            </label>
            <div className="fila">
              <label>
                Serial
                <input value={datos.serial} onChange={cambiar("serial")} required />
              </label>
              <label>
                IMEI <span className="suave">(celulares y PDA)</span>
                <input value={datos.imei} onChange={cambiar("imei")} inputMode="numeric" maxLength={15} />
              </label>
            </div>
            <label>
              Activo fijo <span className="suave">(si ya tiene placa; si no, se registra después)</span>
              <input value={datos.activoFijo} onChange={cambiar("activoFijo")} />
            </label>
          </section>

          <section>
            <h2>Llegada</h2>
            <div className="fila">
              <label>
                Fecha de llegada
                <input type="date" value={datos.fecha} max={hoy()} onChange={cambiar("fecha")} required />
              </label>
              <label>
                Regional
                <select value={regionalId} onChange={(e) => elegirRegional(Number(e.target.value))} required>
                  {regionales.map((r) => <option key={r.id} value={r.id}>{r.abreviacion} · {r.nombre}</option>)}
                </select>
              </label>
            </div>
            <SelectorDestino
              tipos={["sede", "tienda"]}
              sedes={sedesRegional}
              regionales={regionales}
              valor={destino}
              onChange={setDestino}
            />
          </section>

          <section>
            <h2>Compra</h2>
            <div className="fila">
              <label>
                Fecha de compra
                <input type="date" value={datos.fechaCompra} onChange={cambiar("fechaCompra")} />
              </label>
              <label>
                Fin de garantía
                <input type="date" value={datos.finGarantia} onChange={cambiar("finGarantia")} />
              </label>
              <label>
                Fin de leasing
                <input type="date" value={datos.finLeasing} onChange={cambiar("finLeasing")} />
              </label>
            </div>
            <div className="fila">
              <label>
                Ticket
                <input value={datos.ticket} onChange={cambiar("ticket")} placeholder="REQ-..." required />
              </label>
              <label>
                Observaciones
                <input value={datos.observaciones} onChange={cambiar("observaciones")} />
              </label>
            </div>
          </section>

          {error && <p className="error">{error}</p>}
          <button disabled={guardando}>{guardando ? "Guardando..." : "Registrar entrada"}</button>
        </form>
      </main>
    </>
  );
}