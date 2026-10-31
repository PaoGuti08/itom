import { useEffect, useState } from "react";
import { api } from "../api.js";

const OPCIONES = {
  sede: "CEDI o bodega",
  tienda: "Tienda",
  rodamiento: "Rodamiento (una persona)",
};

// Elige a dónde va un activo: una sede, una tienda o una persona (rodamiento).
// "valor" es el objeto que se envía al backend como destino.
export default function SelectorDestino({ tipos, sedes, regionales, valor, onChange }) {
  const tipo = valor.sedeId ? "sede" : valor.tiendaId || valor.tienda ? "tienda" : valor.rodamiento ? "rodamiento" : tipos[0];

  function elegirTipo(nuevo) {
    if (nuevo === "sede") onChange({ sedeId: sedes[0]?.id || "" });
    if (nuevo === "tienda") onChange({ tienda: true });
    if (nuevo === "rodamiento") onChange({ rodamiento: true, regionalId: regionales[0]?.id || "" });
  }

  return (
    <fieldset className="destino">
      <legend>Destino</legend>
      <div className="opciones">
        {tipos.map((t) => (
          <label key={t} className="opcion">
            <input type="radio" checked={tipo === t} onChange={() => elegirTipo(t)} />
            {OPCIONES[t]}
          </label>
        ))}
      </div>

      {tipo === "sede" && (
        <label>
          Sede
          <select value={valor.sedeId || ""} onChange={(e) => onChange({ sedeId: Number(e.target.value) })} required>
            <option value="">Seleccione...</option>
            {sedes.map((s) => (
              <option key={s.id} value={s.id}>{s.nombre}{s.regional ? ` · ${s.regional.abreviacion}` : ""}</option>
            ))}
          </select>
        </label>
      )}

      {tipo === "tienda" && <BuscadorTienda valor={valor} onChange={onChange} />}

      {tipo === "rodamiento" && (
        <>
          <label>
            Responsable
            <input value={valor.responsable || ""} onChange={(e) => onChange({ ...valor, responsable: e.target.value })} required />
          </label>
          <label>
            Cargo
            <input value={valor.cargoResponsable || ""} onChange={(e) => onChange({ ...valor, cargoResponsable: e.target.value })} />
          </label>
          <label>
            Regional
            <select value={valor.regionalId || ""} onChange={(e) => onChange({ ...valor, regionalId: Number(e.target.value) })} required>
              {regionales.map((r) => <option key={r.id} value={r.id}>{r.abreviacion} · {r.nombre}</option>)}
            </select>
          </label>
        </>
      )}
    </fieldset>
  );
}

// Busca tiendas por código o nombre mientras se escribe
function BuscadorTienda({ valor, onChange }) {
  const [texto, setTexto] = useState("");
  const [tiendas, setTiendas] = useState([]);

  useEffect(() => {
    if (texto.trim().length < 3) return;
    // Espera a que se deje de escribir para no consultar en cada tecla
    const espera = setTimeout(() => {
      api(`/catalogos/tiendas?q=${encodeURIComponent(texto.trim())}`).then(setTiendas).catch(() => setTiendas([]));
    }, 300);
    return () => clearTimeout(espera);
  }, [texto]);

  if (valor.tiendaId) {
    return (
      <p className="elegida">
        {valor.tiendaTexto}
        <button type="button" className="enlace" onClick={() => onChange({ tienda: true })}>Cambiar</button>
      </p>
    );
  }

  return (
    <label>
      Tienda
      <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Código o nombre de la tienda" />
      {texto.trim().length >= 3 && (
        <ul className="sugerencias">
          {tiendas.length === 0 && <li className="suave">Sin resultados</li>}
          {tiendas.map((t) => (
            <li key={t.id}>
              <button type="button" onClick={() => onChange({
                tiendaId: t.id,
                tiendaTexto: `${t.codigoTienda} · ${t.nombre} · ${t.centro.regional.abreviacion}`,
              })}>
                {t.codigoTienda} · {t.nombre} <span className="suave">· {t.centro.regional.abreviacion}{t.estado === "CT" ? " · cerrada temporalmente" : ""}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </label>
  );
}