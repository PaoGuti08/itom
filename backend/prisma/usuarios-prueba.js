// Crea o actualiza el equipo de prueba del proyecto de grado: personas ficticias para cada rol.
// Uso (en backend):  npm run usuarios-prueba -- "ContraseñaDePrueba1"
// La contraseña no se guarda en el código: la escribes al ejecutarlo y queda para todos (menos los invitados,
// que entran con código). Se puede ejecutar varias veces: busca a cada persona por su correo.
import "dotenv/config";
import { prisma } from "../src/lib/prisma.js";
import { cifrar } from "../src/lib/password.js";

const DOMINIO = "superm.example";
const FIN_PRACTICA = new Date("2027-06-30T00:00:00");
const INICIO_ENCARGO = new Date("2026-11-15T00:00:00");
const FIN_ENCARGO = new Date("2027-05-15T00:00:00");

const ZONAS = {
  "Zona 1": ["ATN", "ATO", "ATS", "CER", "URA", "EJE", "VAL"],
  "Zona 2": ["BOS", "BON", "CNB", "IBA", "SIB", "SAN", "CAT", "VDU"],
};
const COORDINADORES = [
  ["ATO", "ATN", "ATS", "CER", "URA"],
  ["EJE", "VAL"],
  ["CAT", "SAN", "VDU"],
  ["BON", "BOS", "CNB", "IBA", "SIB"],
];
const REGIONALES = Object.values(ZONAS).flat();

// Lista completa del equipo de prueba
const personas = [];
for (const r of REGIONALES) {
  for (const n of [1, 2]) {
    personas.push({ nombre: `Analista ${r} ${n}`, correo: `analista${n}.${r.toLowerCase()}`, cargo: "Analista IT Regional • Sistemas", rol: "analista", regionales: [r] });
  }
  personas.push({ nombre: `Practicante ${r}`, correo: `practicante.${r.toLowerCase()}`, cargo: "Aprendiz Universitario Profesional • Sistemas", rol: "analista", regionales: [r], finTemporal: FIN_PRACTICA });
}
COORDINADORES.forEach((regs, i) => {
  personas.push({ nombre: `Coordinador ${i + 1}`, correo: `coordinador${i + 1}`, cargo: "Coordinador Tecnología Regional • Sistemas", rol: "coordinador", regionales: regs });
});
personas.push(
  { nombre: "Subgerente Zona 1", correo: "subgerente.zona1", cargo: "Subgerente Operaciones It Tiendas • Sistemas", rol: "subgerencia", zona: "Zona 1" },
  { nombre: "Subgerente Zona 2", correo: "subgerente.zona2", cargo: "Subgerente Operaciones It Tiendas (E) • Sistemas", rol: "subgerencia", zona: "Zona 2", inicioTemporal: INICIO_ENCARGO, finTemporal: FIN_ENCARGO,
    cargoAnterior: "Coordinador Tecnología Regional • Sistemas", rolAnterior: "coordinador" },
  { nombre: "Gestor 1", correo: "gestor1", cargo: "Gestor De Operaciones y Servicios • Sistemas", rol: "gestor", nacional: true },
  { nombre: "Gestor 2", correo: "gestor2", cargo: "Gestor de Compras Operaciones IT • Sistemas", rol: "gestor", nacional: true },
  { nombre: "Gestor De Activos", correo: "colaboracion1", cargo: "Gestor De Activos • Sistemas", rol: "colaboracion_ti", nacional: true },
  { nombre: "Analista Colaboración TI", correo: "colaboracion2", cargo: "Analista de Colaboración IT • Sistemas", rol: "colaboracion_ti", nacional: true },
  { nombre: "Director Tecnología", correo: "director.tecnologia", cargo: "Director Tecnologia Nacional • Sistemas", rol: "invitado", nacional: true },
  { nombre: "Gerente Operaciones", correo: "gerente.operaciones", cargo: "Gerente De Operaciones • Sistemas", rol: "invitado", nacional: true },
  { nombre: "Gerente Infraestructura", correo: "gerente.infraestructura", cargo: "Gerente de Infraestructura Nacional • Sistemas", rol: "invitado", nacional: true },
  { nombre: "Coordinador Infraestructura", correo: "coordinador.infraestructura", cargo: "Coordinador De Infraestructura Nacional • Sistemas", rol: "invitado", nacional: true },
  { nombre: "Coordinador Colaboración", correo: "coordinador.colaboracion", cargo: "Coordinador Colaboración IT • Sistemas", rol: "invitado", nacional: true },
);

async function main() {
  const clave = process.argv[2];
  if (!clave || clave.length < 8) {
    console.error('Escribe la contraseña de prueba (mínimo 8 caracteres): npm run usuarios-prueba -- "ContraseñaDePrueba1"');
    process.exit(1);
  }
  const hash = await cifrar(clave);

  const regionales = await prisma.regional.findMany({ select: { id: true, abreviacion: true } });
  const idRegional = new Map(regionales.map((r) => [r.abreviacion, r.id]));
  const faltan = REGIONALES.filter((r) => !idRegional.has(r));
  if (faltan.length) {
    console.error(`Estas regionales no existen en ITOM: ${faltan.join(", ")}. No se cambió nada.`);
    process.exit(1);
  }
  const zonas = await prisma.zona.findMany({ select: { id: true, nombre: true } });
  const idZona = new Map(zonas.map((z) => [z.nombre, z.id]));
  for (const z of Object.keys(ZONAS)) {
    if (!idZona.has(z)) { console.error(`No existe la zona "${z}". No se cambió nada.`); process.exit(1); }
  }

  let creados = 0;
  let actualizados = 0;
  for (const p of personas) {
    const correo = `${p.correo}@${DOMINIO}`;
    const esInvitado = p.rol === "invitado";
    const datos = {
      nombre: p.nombre,
      cargo: p.cargo,
      rol: p.rol,
      nacional: Boolean(p.nacional),
      zonaId: p.zona ? idZona.get(p.zona) : null,
      inicioTemporal: p.inicioTemporal ?? null,
      finTemporal: p.finTemporal ?? null,
      cargoAnterior: p.cargoAnterior ?? null,
      rolAnterior: p.rolAnterior ?? null,
      avisoTemporalEn: null,
      activo: true,
      suspendidoHasta: null,
      inactivoDefinitivoEn: null,
      // Los invitados no tienen contraseña: entran con un código que les llega al correo
      passwordHash: esInvitado ? null : hash,
      debeCambiarPassword: false,
      vencimientoPassword: null,
    };
    const existe = await prisma.usuario.findUnique({ where: { correo }, select: { id: true } });
    await prisma.$transaction(async (tx) => {
      const u = existe
        ? await tx.usuario.update({ where: { id: existe.id }, data: datos, select: { id: true } })
        : await tx.usuario.create({ data: { correo, ...datos }, select: { id: true } });
      await tx.usuarioRegional.deleteMany({ where: { usuarioId: u.id } });
      if (p.regionales?.length) {
        await tx.usuarioRegional.createMany({ data: p.regionales.map((r) => ({ usuarioId: u.id, regionalId: idRegional.get(r) })) });
      }
    });
    if (existe) actualizados++;
    else creados++;
  }

  // Quien no está en la lista no se toca: se muestra para que decidas
  const correos = personas.map((p) => `${p.correo}@${DOMINIO}`);
  const otros = await prisma.usuario.findMany({
    where: { correo: { notIn: correos } },
    select: { id: true, correo: true, nombre: true, rol: true, esAdmin: true, activo: true },
    orderBy: { id: "asc" },
  });

  const porRol = personas.reduce((a, p) => ({ ...a, [p.rol]: (a[p.rol] ?? 0) + 1 }), {});
  console.log(`Listo: ${creados} creados y ${actualizados} actualizados.`);
  console.log("Por rol:", Object.entries(porRol).map(([r, n]) => `${r} ${n}`).join(" · "));
  if (otros.length) {
    console.log("\nEstos usuarios no están en la lista y quedaron como estaban:");
    for (const o of otros) console.log(`  ${o.id}  ${o.correo}  ${o.nombre}  ${o.rol}${o.esAdmin ? " (admin)" : ""}${o.activo ? "" : " (inactivo)"}`);
  }
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());