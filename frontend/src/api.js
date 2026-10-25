// Llama a la API del backend y agrega el token de la sesión si existe
export async function api(ruta, { metodo = "GET", datos } = {}) {
  const token = sessionStorage.getItem("token");
  const res = await fetch(`/api${ruta}`, {
    method: metodo,
    headers: {
      ...(datos && { "Content-Type": "application/json" }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: datos ? JSON.stringify(datos) : undefined,
  });
  const cuerpo = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(cuerpo.error || "No se pudo conectar con el servidor");
  }
  return cuerpo;
}