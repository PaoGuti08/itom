import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, subirPdf, abrirArchivo } from "../api.js";
import { MOVIMIENTOS, MOVIMIENTOS_POR_ESTADO, ROLES_REGISTRO, fecha, lugar, ubicacion, tipoEquipo, modeloEquipo } from "../formato.js";
import { useSesion } from "../sesion.jsx";
import Encabezado from "../components/Encabezado.jsx";
import EstadoActivo from "../components/EstadoActivo.jsx";

// Una fila de la ficha; si no hay valor muestra una raya
function Dato({ nombre, valor }) {
  return (
    <div className="dato">
      <dt>{nombre}</dt>
      <dd>{valor || "—"}</dd>
    </div>
  );
}

// Acta de entrega en PDF de un movimiento (RF21): verla o adjuntarla
function Acta({ activoId, movimiento, puede, alCambiar }) {
  const [error, setError] = useState("");
  const [subiendo, setSubiendo] = useState(false);
  const ruta = `/activos/${activoId}/movimientos/${movimiento.id}/acta`;

  async function adjuntar(e) {
    const archivo = e.target.files[0];
    e.target.value = "";
    if (!archivo) return;
    setError("");
    setSubiendo(true);
    try {
      await subirPdf(ruta, archivo);
      alCambiar();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubiendo(false);
    }
  }

  return (
    <p className="acta">
      {movimiento.actaPdf && (
        <button type="button" className="enlace" onClick={() => abrirArchivo(ruta).catch((err) => setError(err.message))}>Ver acta (PDF)</button>
      )}
      {puede && (
        <label className="enlace">
          {subiendo ? "Subiendo..." : movimiento.actaPdf ? " · Reemplazar acta" : "Adjuntar acta (PDF)"}
          <input type="file" accept="application/pdf" hidden onChange={adjuntar} disabled={subiendo} />
        </label>
      )}
      {error && <span className="error"> {error}</span>}
    </p>
  );
}

// Formulario corto para registrar el activo fijo cuando se pone la placa en el CEDI
function RegistrarPlaca({ id, alGuardar }) {
  const [placa, setPlaca] = useState("");
  const [error, setError] = useState("");

  async function guardar(e) {
    e.preventDefault();
    setError("");
    try {
      await api(`/activos/${id}/placa`, { metodo: "PATCH", datos: { activoFijo: placa } });
      alGuardar();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <form className="placa" onSubmit={guardar}>
      <input value={placa} onChange={(e) => setPlaca(e.target.value)} placeholder="Activo fijo" required />
      <button className="secundario">Registrar placa</button>
      {error && <span className="error">{error}</span>}
    </form>
  );
}

export default function DetalleActivo() {
  const { id } = useParams();
  const [activo, setActivo] = useState(null);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const { usuario } = useSesion();
  const navigate = useNavigate();

  // "version" cambia cuando hay que volver a cargar el activo (por ejemplo, tras registrar la placa)
  useEffect(() => {
    api(`/activos/${id}`).then(setActivo).catch((err) => setError(err.message));
  }, [id, version]);

  if (error || !activo) {
    return (
      <>
        <Encabezado />
        <main className="contenido">
          <button className="volver enlace" onClick={() => navigate(-1)}>← Volver</button>
          {error ? <p className="error">{error}</p> : <p className="suave">Cargando...</p>}
        </main>
      </>
    );
  }

  const garantiaVigente = activo.finGarantia && new Date(activo.finGarantia) >= new Date();
  const puedeRegistrar = ROLES_REGISTRO.includes(usuario.rol);

  return (
    <>
      <Encabezado />
      <main className="contenido">
        <button className="volver enlace" onClick={() => navigate(-1)}>← Volver</button>

        <div className="detalle-titulo">
          <div>
            <h1 className="mono">{activo.serial}</h1>
            <p className="suave">
              {tipoEquipo(activo.modelo.tipo.nombre)} · {modeloEquipo(activo.modelo)}
            </p>
          </div>
          <EstadoActivo estado={activo.estado} />
        </div>

        {puedeRegistrar && (
          <div className="acciones">
            {MOVIMIENTOS_POR_ESTADO[activo.estado].length > 0 && (
              <Link to={`/activos/${activo.id}/movimiento`} className="boton">Registrar movimiento</Link>
            )}
            {!activo.activoFijo && <RegistrarPlaca id={activo.id} alGuardar={() => setVersion(version + 1)} />}
          </div>
        )}

        <section className="tarjeta">
          <h2>Datos del activo</h2>
          <dl className="ficha">
            <Dato nombre="Activo fijo" valor={activo.activoFijo} />
            <Dato nombre="IMEI" valor={activo.imei} />
            <Dato nombre="Fabricante" valor={activo.modelo.fabricante} />
            <Dato nombre="Modelo" valor={activo.modelo.modelo} />
            <Dato nombre="Inalámbrico" valor={activo.modelo.inalambrico ? "Sí" : "No"} />
            <Dato nombre="Regional" valor={activo.regional ? `${activo.regional.abreviacion} · ${activo.regional.nombre}` : "Nacional"} />
            <Dato nombre="Ubicación" valor={ubicacion(activo)} />
            <Dato nombre="Responsable" valor={activo.responsable && `${activo.responsable}${activo.cargoResponsable ? ` (${activo.cargoResponsable})` : ""}`} />
            <Dato nombre="Centro de costo" valor={activo.centroCosto} />
            <Dato nombre="Fecha de compra" valor={fecha(activo.fechaCompra)} />
            <Dato nombre="Fin de garantía"
              valor={activo.finGarantia && `${fecha(activo.finGarantia)} (${garantiaVigente ? "vigente" : "vencida"})`} />
            <Dato nombre="Fin de leasing" valor={activo.finLeasing && fecha(activo.finLeasing)} />
            <Dato nombre="Último usuario" valor={activo.ultimoLoginUsuario &&
              `${activo.ultimoLoginUsuario} · ${fecha(activo.ultimoLoginFecha)}`} />
            <Dato nombre="Observaciones" valor={activo.observaciones} />
          </dl>
        </section>

        <section className="tarjeta">
          <h2>Historial de movimientos</h2>
          {activo.movimientos.length === 0 && <p className="suave">Sin movimientos registrados.</p>}
          <ol className="historial">
            {activo.movimientos.map((m) => {
              const origen = lugar(m.tiendaOrigen, m.sedeOrigen);
              const destino = lugar(m.tiendaDestino, m.sedeDestino);
              return (
                <li key={m.id}>
                  <div className="historial-cabeza">
                    <strong>{MOVIMIENTOS[m.tipo] || m.tipo}</strong>
                    <span className="suave">{fecha(m.fecha)}</span>
                  </div>
                  {(origen || destino) && (
                    <p>{origen || "—"} → {destino || "—"}</p>
                  )}
                  {(m.responsableAnterior || m.responsableNuevo) && (
                    <p>Responsable: {m.responsableAnterior || "—"} → {m.responsableNuevo || "—"}</p>
                  )}
                  <p className="suave">
                    {m.ticket && <>Ticket {m.ticket} · </>}Registró {m.usuario.nombre}
                  </p>
                  {m.observaciones && <p className="suave">{m.observaciones}</p>}
                  {(m.actaPdf || puedeRegistrar) && (
                    <Acta activoId={activo.id} movimiento={m} puede={puedeRegistrar} alCambiar={() => setVersion((v) => v + 1)} />
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      </main>
    </>
  );
}