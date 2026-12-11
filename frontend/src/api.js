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
// Sube un PDF (por ejemplo el acta de un movimiento) como cuerpo de la petición
export async function subirPdf(ruta, archivo) {
  const token = sessionStorage.getItem("token");
  const res = await fetch(`/api${ruta}`, {
    method: "PUT",
    headers: { "Content-Type": "application/pdf", ...(token && { Authorization: `Bearer ${token}` }) },
    body: archivo,
  });
  const cuerpo = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(cuerpo.error || "No se pudo subir el archivo");
  return cuerpo;
}

// Abre en otra pestaña un archivo protegido (el enlace directo no lleva el token)
export async function abrirArchivo(ruta) {
  const token = sessionStorage.getItem("token");
  const ventana = window.open("", "_blank");
  const res = await fetch(`/api${ruta}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) {
    ventana?.close();
    const cuerpo = await res.json().catch(() => ({}));
    throw new Error(cuerpo.error || "No se pudo abrir el archivo");
  }
  const url = URL.createObjectURL(await res.blob());
  if (ventana) ventana.location.href = url;
  else window.location.assign(url);
}
