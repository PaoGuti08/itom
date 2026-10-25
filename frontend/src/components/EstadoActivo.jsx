import { ESTADOS } from "../formato.js";

export default function EstadoActivo({ estado }) {
  return <span className={`estado estado-${estado}`}>{ESTADOS[estado] || estado}</span>;
}