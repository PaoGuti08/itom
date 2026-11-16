// Carga la lista base de cargos por área (con su gama) y los modelos ficticios de celular de cada gama.
// Uso (en backend):  node prisma/cargos-y-gamas.js
//
// - La gama de cada cargo sale de la matriz de gamas (lib/celulares.js, gamaSugerida).
// - Se puede ejecutar varias veces: no duplica nada y no cambia la gama de un cargo que ya existe.
// - Los cargos nuevos que lleguen en las solicitudes los creas tú en Administración → Cargos y gamas.
import "dotenv/config";
import { prisma } from "../src/lib/prisma.js";
import { gamaSugerida, GAMAS } from "../src/lib/celulares.js";
import { normalizar } from "../src/lib/despachos.js";

const CARGOS = {
  "Tiendas": ["Jefe de tienda", "Subjefe de tienda", "Asistente de ventas", "Consejero de tienda", "Supervisor de zona de tiendas"],
  "Seguridad": ["Analista de seguridad", "Supervisor de seguridad", "Jefe de seguridad", "Coordinador de seguridad nacional", "Gerente de seguridad"],
  "Logística": ["Auxiliar de bodega", "Supervisor de picking", "Supervisor de recibo", "Jefe de despachos", "Jefe de logística", "Analista logístico", "Conductor"],
  "Tecnología": ["Analista IT regional", "Coordinador tecnología regional", "Subgerente operaciones IT tiendas", "Gerente de infraestructura nacional", "Director de tecnología nacional"],
  "Talento humano": ["Asistente de talento humano", "Analista de nómina", "Business partner", "Jefe de talento humano"],
  "Administrativa y financiera": ["Recepcionista", "Mensajero", "Analista administrativo regional", "Analista contable", "Auditor interno"],
  "Comercial": ["Analista comercial", "Gerente de categoría", "Director comercial"],
  "Operaciones": ["Jefe de zona", "Gerente regional", "Director de operaciones", "Vicepresidente de operaciones"],
};

// Un modelo ficticio por gama (marca inventada)
const MODELOS = { premium: "NOVA ULTRA 9", alta: "NOVA PRO 8", media_alta: "NOVA 7 PLUS", media: "NOVA 6", baja: "NOVA LITE 5" };

async function main() {
  // 1. Cargos
  const existentes = await prisma.cargoEmpresa.findMany({ select: { id: true, nombre: true } });
  const yaEsta = new Set(existentes.map((c) => normalizar(c.nombre)));
  let creados = 0;
  for (const [area, nombres] of Object.entries(CARGOS)) {
    for (const nombre of nombres) {
      if (yaEsta.has(normalizar(nombre))) continue;
      await prisma.cargoEmpresa.create({ data: { nombre, area, gama: gamaSugerida(nombre) } });
      yaEsta.add(normalizar(nombre));
      creados += 1;
    }
  }
  console.log(`Cargos: ${creados} creados, ${existentes.length} ya estaban.`);

  // 2. Modelos de celular por gama
  const tipos = await prisma.tipoEquipo.findMany({ select: { id: true, nombre: true } });
  const tipo = tipos.find((t) => /CELULAR|MOVIL|SMARTPHONE/.test(normalizar(t.nombre)));
  if (!tipo) {
    console.log("No hay un tipo de equipo Celular: créalo y ejecuta otra vez para cargar los modelos.");
  } else {
    for (const [gama, modelo] of Object.entries(MODELOS)) {
      await prisma.modeloEquipo.upsert({
        where: { tipoId_modelo: { tipoId: tipo.id, modelo } },
        update: { gama },
        create: { tipoId: tipo.id, modelo, fabricante: "NOVA", gama },
      });
    }
    console.log("Modelos:", Object.entries(MODELOS).map(([g, m]) => `${m} (${GAMAS[g]})`).join(" · "));
  }

  // 3. Solicitudes que ya tenían escrito un cargo igual a uno de la lista
  const cargos = await prisma.cargoEmpresa.findMany({ select: { id: true, nombre: true } });
  const porNombre = new Map(cargos.map((c) => [normalizar(c.nombre), c]));
  const sinCargo = await prisma.solicitudCelular.findMany({ where: { cargoId: null, cargo: { not: null } }, select: { id: true, cargo: true } });
  let enlazadas = 0;
  for (const s of sinCargo) {
    const c = porNombre.get(normalizar(s.cargo));
    if (!c) continue;
    await prisma.solicitudCelular.update({ where: { id: s.id }, data: { cargoId: c.id, cargo: c.nombre } });
    enlazadas += 1;
  }
  const quedan = sinCargo.length - enlazadas;
  console.log(`Solicitudes anteriores: ${enlazadas} quedaron con su cargo de la lista.${quedan ? ` ${quedan} tienen un cargo que no está en la lista: búscalas en Cargos y gamas.` : ""}`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());