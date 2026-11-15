// Reglas del maestro de tiendas: qué cambia en cada tienda con la descarga de TiendasSAP.
// No toca la base de datos: recibe lo que hay en ITOM y devuelve lo que se debe hacer.
// Así se puede probar sola y la ruta solo se encarga de guardar.

export const ESTADOS_TIENDA = ["AC", "CT", "CE"];
export const MAX_FILAS_MAESTRO = 10000;

// Texto limpio. "[null]" o "NULL" (lo que deja pgAdmin al copiar) cuentan como vacío.
const texto = (v, max) => {
  const t = String(v ?? "").trim().replace(/\s+/g, " ");
  return /^\[?null\]?$/i.test(t) ? "" : t.slice(0, max);
};
const dia = (fecha) => (fecha ? new Date(fecha).toISOString().slice(0, 10) : "");

// Fechas de SAP: el Excel las trae como 2024-10-31 y el CSV como 31/10/24 (o 31/10/2024).
// Devuelve aaaa-mm-dd, "" si viene vacía o null si no se entiende.
export function fechaSap(valor) {
  const t = texto(valor, 10);
  if (!t) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  if (!m) return null;
  let anio = Number(m[3]);
  if (m[3].length === 2) anio += anio <= (new Date().getFullYear() % 100) + 1 ? 2000 : 1900; // 98 → 1998, 24 → 2024
  const iso = `${anio}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return !isNaN(d) && d.toISOString().slice(0, 10) === iso ? iso : null; // descarta 31/02
}

// "CL 44 B # 86 - 30" y "cl 44b #86-30" son la misma dirección: se comparan sin espacios ni signos
export const mismaDireccion = (a, b) => {
  const n = (v) => String(v ?? "").toUpperCase().normalize("NFD").replace(/[^0-9A-Z]/g, "");
  return n(a) === n(b);
};

// Revisa cada fila del archivo. Devuelve las filas limpias y los errores.
export function limpiarFilasSap(filas) {
  const limpias = [];
  const errores = [];
  for (const f of filas) {
    const codigo = texto(f.codigo, 8).toUpperCase();
    const cliente = texto(f.cliente, 10).replace(/\.0$/, ""); // Excel a veces lo trae como número
    if (!codigo && !cliente) continue; // filas vacías al final del archivo
    const estado = texto(f.estado, 2).toUpperCase();
    const apertura = fechaSap(f.apertura);

    if (!/^[0-9A-Z]{8}$/.test(codigo)) { errores.push({ fila: f.fila, motivo: `COD_TIENDA no válido: ${codigo || "(vacío)"}` }); continue; }
    if (!/^[0-9A-Z-]{1,10}$/i.test(cliente)) { errores.push({ fila: f.fila, motivo: `CLIENTE no válido en ${codigo}` }); continue; }
    if (!ESTADOS_TIENDA.includes(estado)) { errores.push({ fila: f.fila, motivo: `Estado desconocido en ${codigo}: ${estado || "(vacío)"}` }); continue; }
    if (apertura === null) { errores.push({ fila: f.fila, motivo: `FECHA_APERTURA no válida en ${codigo}` }); continue; }

    limpias.push({
      fila: f.fila,
      codigo,
      cliente,
      estado,
      apertura: apertura || null,
      nombre: texto(f.nombre, 60) || null,
      direccion: texto(f.direccion, 120) || null,
      gerente: texto(f.gerente, 80) || null,
      jefeZona: texto(f.jefeZona, 80) || null,
    });
  }
  return { limpias, errores };
}

// SAP deja el código viejo en CE cuando una tienda se traslada y le crea uno nuevo con el mismo CLIENTE.
// Por cada CLIENTE se toma la fila vigente: la que no está cerrada.
// Si todas están cerradas, la que ITOM ya tiene (o la primera).
function filaVigente(grupo, codigoEnItom) {
  const abiertas = grupo.filter((f) => f.estado !== "CE");
  if (abiertas.length === 1) return { fila: abiertas[0] };
  if (abiertas.length > 1) {
    return { error: `El CLIENTE ${grupo[0].cliente} aparece abierto con varios códigos: ${abiertas.map((f) => f.codigo).join(", ")}` };
  }
  return { fila: grupo.find((f) => f.codigo === codigoEnItom) ?? grupo[0] };
}

// Compara el archivo con ITOM.
// tiendas: las de ITOM ({ id, cliente, codigoTienda, nombre, estado, direccion, fechaApertura, fechaCierre,
//          gerenteVentas, jefeZona, centroId }).
// centros: Map de código de centro (6A03) → { id, regional } (regional = abreviación, por ejemplo ATN).
// hoy: fecha de hoy (aaaa-mm-dd) para traslados y cierres.
// direcciones: Map de tiendaId → { pendiente, rechazadas } con lo que ya se le preguntó al gestor:
//              la dirección de SAP que está por confirmar y las que el gestor decidió no usar.
export function compararSap(limpias, tiendas, centros, hoy, direcciones = new Map()) {
  const sinCeros = (cliente) => String(cliente).replace(/^0+/, ""); // "014020" y "14020" son el mismo cliente
  const porCliente = new Map(tiendas.map((t) => [sinCeros(t.cliente), t]));
  const porCodigo = new Map(tiendas.map((t) => [t.codigoTienda, t]));
  const regionalDe = (centroId) => [...centros.values()].find((c) => c.id === centroId)?.regional ?? "?";

  const grupos = new Map();
  for (const f of limpias) {
    const clave = sinCeros(f.cliente);
    if (!grupos.has(clave)) grupos.set(clave, []);
    grupos.get(clave).push(f);
  }

  const errores = [];
  const porConfirmar = []; // { tiendaId, codigo, nombre, anterior, propuesta }
  const nuevas = [];
  const actualizar = []; // { id, data, cambios: [{ campo, anterior, nuevo }], traslado }
  let sinCambios = 0;
  const cerradasSinCentro = []; // cerradas de centros que ITOM no maneja: no se cargan
  const vistos = new Set();

  for (const [clave, grupo] of grupos) {
    const cliente = grupo[0].cliente;
    // Se busca por CLIENTE; si ITOM no lo tiene, por el código de tienda
    const t = porCliente.get(clave) ?? grupo.map((f) => porCodigo.get(f.codigo)).find(Boolean);
    if (t && vistos.has(t.id)) { errores.push({ fila: grupo[0].fila, motivo: `${t.codigoTienda} aparece con dos CLIENTE distintos en el archivo` }); continue; }
    const { fila: f, error } = filaVigente(grupo, t?.codigoTienda);
    if (error) { errores.push({ fila: grupo[0].fila, motivo: error }); if (t) vistos.add(t.id); continue; }
    const prefijo = f.codigo.slice(0, 4);

    // Tienda que ITOM no tiene: se crea, también si ya está cerrada (CE), porque a las cerradas
    // todavía hay que cancelarles o trasladarles el canal del ISP y trasladar sus activos.
    if (!t) {
      const centro = centros.get(prefijo);
      // Una cerrada de un centro que ITOM no maneja (por ejemplo, un centro que ya no existe) no es un error
      if (!centro && f.estado === "CE") { cerradasSinCentro.push({ codigo: f.codigo, nombre: f.nombre ?? f.codigo, centro: prefijo }); continue; }
      if (!centro) { errores.push({ fila: f.fila, motivo: `El centro ${prefijo} de ${f.codigo} no existe en ITOM` }); continue; }
      if (porCodigo.has(f.codigo)) { errores.push({ fila: f.fila, motivo: `${f.codigo} ya es de otra tienda en ITOM, con otro CLIENTE` }); continue; }
      nuevas.push({
        cliente,
        codigoTienda: f.codigo,
        nombre: f.nombre ?? f.codigo,
        estado: f.estado,
        direccion: f.direccion,
        fechaApertura: f.apertura ? new Date(f.apertura) : null,
        gerenteVentas: f.gerente,
        jefeZona: f.jefeZona,
        centroId: centro.id,
        regional: centro.regional,
      });
      continue;
    }

    vistos.add(t.id);
    const data = {};
    const cambios = [];
    let traslado = null;

    // Cambio de código: la tienda pasó a otro centro (y quizá a otra regional)
    if (f.codigo !== t.codigoTienda) {
      const centro = centros.get(prefijo);
      const dueno = porCodigo.get(f.codigo);
      if (!centro) { errores.push({ fila: f.fila, motivo: `El centro ${prefijo} de ${f.codigo} no existe en ITOM` }); continue; }
      if (dueno && dueno.id !== t.id) { errores.push({ fila: f.fila, motivo: `${f.codigo} ya es de otra tienda en ITOM, con otro CLIENTE` }); continue; }
      data.codigoTienda = f.codigo;
      data.centroId = centro.id;
      traslado = {
        codigoAnterior: t.codigoTienda,
        codigoNuevo: f.codigo,
        centroOrigenId: t.centroId,
        centroDestinoId: centro.id,
        fecha: new Date(hoy),
      };
      cambios.push({
        campo: "traslado",
        anterior: `${t.codigoTienda} · ${regionalDe(t.centroId)}`,
        nuevo: `${f.codigo} · ${centro.regional}`,
      });
    }

    if (f.estado !== t.estado) {
      data.estado = f.estado;
      cambios.push({ campo: "estado", anterior: t.estado, nuevo: f.estado });
      if (f.estado === "CE" && !t.fechaCierre) data.fechaCierre = new Date(hoy);
      if (f.estado !== "CE" && t.fechaCierre) data.fechaCierre = null;
    }

    // Dirección: ITOM nunca la cambia sola. Si ITOM no tenía, se llena; si SAP trae otra, queda por confirmar.
    // Si el gestor ya dijo que no a esa dirección (por ejemplo, porque puso la nueva en un traslado y SAP
    // no se ha actualizado), no se vuelve a preguntar.
    if (f.direccion && !t.direccion) data.direccion = f.direccion;
    if (f.direccion && t.direccion && !mismaDireccion(f.direccion, t.direccion)) {
      const ya = direcciones.get(t.id);
      const preguntada = ya && (mismaDireccion(ya.pendiente, f.direccion) || ya.rechazadas.some((r) => mismaDireccion(r, f.direccion)));
      if (!preguntada) porConfirmar.push({ tiendaId: t.id, codigo: f.codigo, nombre: f.nombre ?? t.nombre, anterior: t.direccion, propuesta: f.direccion });
    }

    // Textos: solo se cambian si SAP trae un valor. El primer llenado (cuando ITOM no tenía nada) no va al historial.
    const textos = [
      ["nombre", "nombre", f.nombre],
      ["gerenteVentas", "gerente de ventas", f.gerente],
      ["jefeZona", "jefe de zona", f.jefeZona],
    ];
    for (const [campo, etiqueta, valor] of textos) {
      if (valor && valor !== t[campo]) {
        data[campo] = valor;
        if (t[campo]) cambios.push({ campo: etiqueta, anterior: t[campo], nuevo: valor });
      }
    }
    if (f.apertura && f.apertura !== dia(t.fechaApertura)) data.fechaApertura = new Date(f.apertura);

    if (Object.keys(data).length) actualizar.push({ id: t.id, codigo: f.codigo, nombre: f.nombre ?? t.nombre, data, cambios, traslado });
    else sinCambios++;
  }

  // Tiendas abiertas en ITOM que no vinieron en el archivo: no se tocan, solo se avisan
  const faltan = tiendas.filter((t) => !vistos.has(t.id) && t.estado !== "CE");

  return { nuevas, actualizar, porConfirmar, sinCambios, cerradasSinCentro, faltan, errores };
}

// ---------- BCT (semanal) ----------
// De BCT salen los puestos POS y la ubicación: departamento, municipio, barrio y coordenadas.
// La dirección no: esa la manda TiendasSAP, que es diaria.

// Colombia, con San Andrés y Leticia. Una coordenada fuera de aquí está mal escrita.
const COLOMBIA = { latMin: -4.3, latMax: 13.6, lngMin: -82, lngMax: -66.8 };
// Menos de unos 50 metros de diferencia se toma como el mismo punto
const MISMO_PUNTO = 0.0005;

// Coordenadas como texto "4.609710,-74.081750" (así se guardan las propuestas y se arma el enlace de Maps)
export const textoCoordenadas = (lat, lng) => `${Number(lat).toFixed(6)},${Number(lng).toFixed(6)}`;
export const enlaceMaps = (lat, lng) => `https://www.google.com/maps?q=${textoCoordenadas(lat, lng)}`;
const mismoPunto = (a, b) => {
  const [la1, lo1] = String(a).split(",").map(Number);
  const [la2, lo2] = String(b).split(",").map(Number);
  return Math.abs(la1 - la2) < MISMO_PUNTO && Math.abs(lo1 - lo2) < MISMO_PUNTO;
};

// Número con punto o coma decimal: "4,6097" y "4.6097" valen lo mismo
const numero = (v) => {
  const t = texto(v, 20).replace(",", ".");
  return t === "" ? null : Number(t);
};

// Revisa cada fila de BCT. Devuelve un Map código → datos, los errores y las coordenadas para revisar
// (vacías no cuentan: simplemente no se cargan).
export function limpiarFilasBct(filas) {
  const leidas = new Map();
  const errores = [];
  const revisar = [];
  for (const f of filas) {
    const codigo = texto(f.codigo, 8).toUpperCase();
    if (!codigo) continue; // filas sin código de tienda (por ejemplo, CEDI)
    const puestos = numero(f.puestos);
    if (puestos !== null && (!Number.isInteger(puestos) || puestos < 0 || puestos > 50)) {
      errores.push({ fila: f.fila, motivo: `PUESTOS_POS no es un número válido en ${codigo}` });
      continue;
    }
    const lat = numero(f.latitud);
    const lng = numero(f.longitud);
    let coordenadas = null;
    if (lat !== null || lng !== null) {
      const enColombia = lat !== null && lng !== null && lat >= COLOMBIA.latMin && lat <= COLOMBIA.latMax && lng >= COLOMBIA.lngMin && lng <= COLOMBIA.lngMax;
      if (enColombia) coordenadas = textoCoordenadas(lat, lng);
      else revisar.push({ fila: f.fila, codigo, latitud: texto(f.latitud, 20), longitud: texto(f.longitud, 20) });
    }
    leidas.set(codigo, {
      puestos,
      departamento: texto(f.departamento, 40) || null,
      municipio: texto(f.municipio, 60) || null,
      barrio: texto(f.barrio, 60) || null,
      coordenadas,
    });
  }
  return { leidas, errores, revisar };
}

// Compara BCT con ITOM.
// tiendas: las de ITOM con { id, codigoTienda, nombre, puestosPos, departamento, municipio, barrio, latitud, longitud }.
// preguntadas: Map tiendaId → { pendiente, rechazadas } de coordenadas que ya se le preguntaron al gestor.
export function compararBct(leidas, tiendas, preguntadas = new Map()) {
  const actualizar = []; // { id, codigo, nombre, data, cambios }
  const porConfirmar = []; // { tiendaId, codigo, nombre, anterior, propuesta }
  let sinCambios = 0;
  const encontradas = new Set();

  for (const t of tiendas) {
    const b = leidas.get(t.codigoTienda);
    if (!b) continue;
    encontradas.add(t.codigoTienda);
    const data = {};
    const cambios = [];

    // Puestos POS: el primer llenado no va al historial
    if (b.puestos !== t.puestosPos) {
      data.puestosPos = b.puestos;
      if (t.puestosPos !== null) cambios.push({ campo: "puestos POS", anterior: String(t.puestosPos), nuevo: String(b.puestos ?? "") });
    }

    // Departamento, municipio y barrio: solo si BCT trae un valor
    for (const [campo, etiqueta] of [["departamento", "departamento"], ["municipio", "municipio"], ["barrio", "barrio"]]) {
      if (b[campo] && b[campo] !== t[campo]) {
        data[campo] = b[campo];
        if (t[campo]) cambios.push({ campo: etiqueta, anterior: t[campo], nuevo: b[campo] });
      }
    }

    // Coordenadas: igual que la dirección. Si ITOM no tenía, se llenan; si BCT trae otro punto, queda por confirmar
    // (por ejemplo, la tienda se trasladó y tú ya pusiste la ubicación nueva, pero BCT sigue con la vieja).
    if (b.coordenadas) {
      const [lat, lng] = b.coordenadas.split(",").map(Number);
      if (t.latitud == null || t.longitud == null) {
        data.latitud = lat;
        data.longitud = lng;
      } else {
        const actual = textoCoordenadas(t.latitud, t.longitud);
        if (!mismoPunto(actual, b.coordenadas)) {
          const ya = preguntadas.get(t.id);
          const preguntada = ya && ((ya.pendiente && mismoPunto(ya.pendiente, b.coordenadas)) || ya.rechazadas.some((r) => mismoPunto(r, b.coordenadas)));
          if (!preguntada) porConfirmar.push({ tiendaId: t.id, codigo: t.codigoTienda, nombre: t.nombre, anterior: actual, propuesta: b.coordenadas });
        }
      }
    }

    const preguntar = porConfirmar.at(-1)?.tiendaId === t.id;
    if (Object.keys(data).length) actualizar.push({ id: t.id, codigo: t.codigoTienda, nombre: t.nombre, data, cambios });
    else if (!preguntar) sinCambios++;
  }
  const noEstan = [...leidas.keys()].filter((c) => !encontradas.has(c));
  return { actualizar, porConfirmar, sinCambios, noEstan };
}