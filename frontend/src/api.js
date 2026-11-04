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
  // La sesión dejó de valer (vencida, usuario desactivado o suspendido): volver al inicio de sesión
  if (res.status === 401 && token) {
    sessionStorage.clear();
    window.location.assign("/login");
  }
  if (!res.ok) {
    throw new Error(cuerpo.error || "No se pudo conectar con el servidor");
  }
  return cuerpo;
}