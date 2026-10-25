import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../api.js";
import { MOVIMIENTOS, fecha, lugar, ubicacion } from "../formato.js";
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

export default function DetalleActivo() {
  const { id } = useParams();
  const [activo, setActivo] = useState(null);
  const [error, setError] = useState("");
  const navigate = useNavigate();

  useEffect(() => {
    api(`/activos/${id}`).then(setActivo).catch((err) => setError(err.message));
  }, [id]);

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

  return (
    <>
      <Encabezado />
      <main className="contenido">
        <button className="volver enlace" onClick={() => navigate(-1)}>← Volver</button>

        <div className="detalle-titulo">
          <div>
            <h1 className="mono">{activo.serial}</h1>
            <p className="suave">
              {activo.modelo.tipo.nombre} · {activo.modelo.descripcion || activo.modelo.modelo}
            </p>
          </div>
          <EstadoActivo estado={activo.estado} />
        </div>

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
                </li>
              );
            })}
          </ol>
        </section>
      </main>
    </>
  );
}