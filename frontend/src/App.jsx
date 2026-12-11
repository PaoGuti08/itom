import { Navigate, Route, Routes } from "react-router-dom";
import { useSesion } from "./sesion.jsx";
import Login from "./pages/Login.jsx";
import IngresoInvitado from "./pages/IngresoInvitado.jsx";
import CambiarPassword from "./pages/CambiarPassword.jsx";
import Inicio from "./pages/Inicio.jsx";
import ConsultarActivo from "./pages/ConsultarActivo.jsx";
import DetalleActivo from "./pages/DetalleActivo.jsx";
import RegistrarEntrada from "./pages/RegistrarEntrada.jsx";
import RegistrarMovimiento from "./pages/RegistrarMovimiento.jsx";
import Despachos from "./pages/Despachos.jsx";
import ImportarIntune from "./pages/ImportarIntune.jsx";
import ImportarDespachos from "./pages/ImportarDespachos.jsx";
import DetalleDespacho from "./pages/DetalleDespacho.jsx";
import PosFalla from "./pages/PosFalla.jsx";
import CargarCorte from "./pages/CargarCorte.jsx";
import InformeSemanal from "./pages/InformeSemanal.jsx";
import EnviarInforme from "./pages/EnviarInforme.jsx";
import Administracion from "./pages/Administracion.jsx";
import MaestroTiendas from "./pages/MaestroTiendas.jsx";
import ConsultaTiendas from "./pages/ConsultaTiendas.jsx";
import FichaTienda from "./pages/FichaTienda.jsx";
import MiEquipo from "./pages/MiEquipo.jsx";
import Invitados from "./pages/Invitados.jsx";
import Cargos from "./pages/Cargos.jsx";
import Celulares from "./pages/Celulares.jsx";
import SolicitudCelular from "./pages/SolicitudCelular.jsx";
import RevisionCelulares from "./pages/RevisionCelulares.jsx";
import LotesCelulares from "./pages/LotesCelulares.jsx";
import LoteCelulares from "./pages/LoteCelulares.jsx";
import Renovacion from "./pages/Renovacion.jsx";
import Conectividad from "./pages/Conectividad.jsx";
import SolicitudCompra from "./pages/SolicitudCompra.jsx";
import AprobadasCelulares from "./pages/AprobadasCelulares.jsx";
import Compras from "./pages/Compras.jsx";
import Informes from "./pages/Informes.jsx";
import Backlog from "./pages/Backlog.jsx";
import PortalAyuda from "./pages/PortalAyuda.jsx";
import Indicadores from "./pages/Indicadores.jsx";

// Solo deja ver la pantalla si hay sesión.
// Con contraseña temporal, solo deja ver la pantalla de cambio.
function Protegida({ children, permitirTemporal = false }) {
  const { usuario } = useSesion();
  if (!usuario) return <Navigate to="/login" replace />;
  if (usuario.debeCambiarPassword && !permitirTemporal) {
    return <Navigate to="/cambiar-password" replace />;
  }
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/invitado" element={<IngresoInvitado />} />
      <Route
        path="/cambiar-password"
        element={<Protegida permitirTemporal><CambiarPassword /></Protegida>}
      />
      <Route path="/" element={<Protegida><Inicio /></Protegida>} />

      {/* Activos */}
      <Route path="/activos" element={<Protegida><ConsultarActivo /></Protegida>} />
      <Route path="/activos/intune" element={<Protegida><ImportarIntune /></Protegida>} />
      <Route path="/activos/nuevo" element={<Protegida><RegistrarEntrada /></Protegida>} />
      <Route path="/activos/:id" element={<Protegida><DetalleActivo /></Protegida>} />
      <Route path="/activos/:id/movimiento" element={<Protegida><RegistrarMovimiento /></Protegida>} />

      {/* Despachos */}
      <Route path="/despachos" element={<Protegida><Despachos /></Protegida>} />
      <Route path="/despachos/nuevo" element={<Protegida><ImportarDespachos /></Protegida>} />
      <Route path="/despachos/:id" element={<Protegida><DetalleDespacho /></Protegida>} />

      {/* Solicitudes de celulares */}
      <Route path="/celulares" element={<Protegida><Celulares /></Protegida>} />
      <Route path="/celulares/revision" element={<Protegida><RevisionCelulares /></Protegida>} />
      <Route path="/celulares/aprobadas" element={<Protegida><AprobadasCelulares /></Protegida>} />
      <Route path="/celulares/lotes" element={<Protegida><LotesCelulares /></Protegida>} />
      <Route path="/celulares/lotes/:id" element={<Protegida><LoteCelulares /></Protegida>} />
      <Route path="/celulares/nueva" element={<Protegida><SolicitudCelular /></Protegida>} />
      <Route path="/celulares/:id" element={<Protegida><SolicitudCelular /></Protegida>} />

      {/* POS en falla */}
      <Route path="/pos" element={<Protegida><PosFalla /></Protegida>} />
      <Route path="/pos/cargar" element={<Protegida><CargarCorte /></Protegida>} />
      <Route path="/pos/enviar" element={<Protegida><EnviarInforme /></Protegida>} />
      <Route path="/pos/informe-diario" element={<Protegida><EnviarInforme /></Protegida>} />
      <Route path="/pos/bct" element={<Navigate to="/tiendas" replace />} />

      {/* Portal de Informes */}
      <Route path="/informes/pos-semanal" element={<Protegida><InformeSemanal /></Protegida>} />
      <Route path="/informes" element={<Protegida><Informes /></Protegida>} />
      <Route path="/backlog" element={<Protegida><Backlog /></Protegida>} />
      <Route path="/ayuda" element={<Protegida><PortalAyuda /></Protegida>} />
      <Route path="/informes/indicadores" element={<Protegida><Indicadores /></Protegida>} />
      <Route path="/renovacion" element={<Protegida><Renovacion /></Protegida>} />
      <Route path="/compras" element={<Protegida><Compras /></Protegida>} />
      <Route path="/compras/revision" element={<Protegida><Compras vista="revision" /></Protegida>} />
      <Route path="/compras/aprobadas" element={<Protegida><Compras vista="aprobadas" /></Protegida>} />
      <Route path="/compras/nueva" element={<Protegida><SolicitudCompra /></Protegida>} />
      <Route path="/compras/:id" element={<Protegida><SolicitudCompra /></Protegida>} />
      <Route path="/conectividad" element={<Protegida><Conectividad /></Protegida>} />

      {/* Administración */}
      <Route path="/administracion" element={<Protegida><Administracion /></Protegida>} />
      <Route path="/usuarios" element={<Navigate to="/administracion" replace />} />
      <Route path="/tiendas" element={<Protegida><MaestroTiendas /></Protegida>} />
      <Route path="/consulta-tiendas" element={<Protegida><ConsultaTiendas /></Protegida>} />
      <Route path="/consulta-tiendas/:id" element={<Protegida><FichaTienda /></Protegida>} />
      <Route path="/equipo" element={<Protegida><MiEquipo /></Protegida>} />
      <Route path="/invitados" element={<Protegida><Invitados /></Protegida>} />
      <Route path="/cargos" element={<Protegida><Cargos /></Protegida>} />

      {/* Cualquier otra dirección lleva al inicio */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}