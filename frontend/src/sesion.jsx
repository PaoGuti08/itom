import { createContext, useContext, useState } from "react";

const SesionContext = createContext(null);

function leerUsuario() {
  try {
    return JSON.parse(sessionStorage.getItem("usuario"));
  } catch {
    return null;
  }
}

// Guarda quién inició sesión para que todas las pantallas lo sepan
export function SesionProvider({ children }) {
  const [usuario, setUsuario] = useState(leerUsuario);

  function iniciar(token, datos) {
    sessionStorage.setItem("token", token);
    sessionStorage.setItem("usuario", JSON.stringify(datos));
    setUsuario(datos);
  }

  function cerrar() {
    sessionStorage.clear();
    setUsuario(null);
  }

  return (
    <SesionContext.Provider value={{ usuario, iniciar, cerrar }}>
      {children}
    </SesionContext.Provider>
  );
}

export const useSesion = () => useContext(SesionContext);