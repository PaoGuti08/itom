import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

// [abreviatura, código, nombre]
const regionales = [
  ["ATN", "6010", "Antioquia Norte"],
  ["ATS", "6020", "Antioquia Sur"],
  ["BOS", "6030", "Bogotá Sur"],
  ["CNB", "6040", "Cundinamarca Norte y Boyacá"],
  ["CST", "6050", "Cundinamarca Sur y Territorios Especiales"],
  ["VAL", "6060", "Valle"],
  ["SAN", "6070", "Santander"],
  ["CAT", "6080", "Costa Norte y Atlántico"],
  ["EJE", "6090", "Eje Cafetero"],
  ["SAB", "6100", "Sabanas"],
  ["ATO", "6110", "Antioquia Oriente"],
  ["VDU", "6120", "Valledupar"],
  ["BON", "6130", "Bogotá Norte"],
];

// [código centro, nombre, regional, zona]
const centros = [
  ["6A01", "Antioquia Sur", "ATS", null],
  ["6A03", "Antioquia Norte", "ATN", null],
  ["6A04", "Tocancipá", "CNB", null],
  ["6A05", "Valle del Cauca", "VAL", null],
  ["6A06", "Bogotá Sur", "BOS", null],
  ["6A07", "Laboratorio 6A07", "ATS", null],
  ["6A08", "Sibaté", "CST", "CST-SIB"],
  ["6A09", "Bogotá Norte", "BOS", null],
  ["6A10", "Bucaramanga", "SAN", null],
  ["6A12", "Costa Norte", "CAT", null],
  ["6A13", "Antioquia Apartadó", "ATN", null],
  ["6A14", "Cereté", "ATN", null],
  ["6A15", "Tunja", "CNB", null],
  ["6A18", "Ibagué", "CST", "CST-IBA"],
  ["6A19", "Popayán", "VAL", null],
  ["6A20", "Nariño", "VAL", null],
  ["6A22", "Cúcuta", "SAN", null],
  ["6A23", "Valledupar", "CAT", null],
  ["6A24", "San Andrés", "CAT", null],
  ["6A25", "Territorios Especiales", "CST", "CST-SIB"],
  ["6A26", "Amazonas", "CST", "CST-IBA"],
  ["6A27", "Eje", "EJE", null],
  ["6A28", "Chocó", "EJE", null],
  ["6A29", "Antioquia Apartadó", "SAB", "SAB-URA"],
  ["6A30", "Cereté", "SAB", "SAB-CER"],
  ["6A31", "Antioquia Oriente", "ATO", null],
  ["6A32", "Valledupar", "VDU", null],
  ["6A33", "Bogotá Norte", "BON", null],
];

const tiposEquipo = [
  "ADAPTADOR DE VIDEO", "AP", "BATERÍA PDA", "CAJON MONEDERO", "CAMARA PC",
  "CARGADOR PORTATIL", "CELULAR", "COMBO MOUSE Y TECLADO", "COMPUTADOR ESCRITORIO",
  "COMPUTADOR PORTATIL", "CPU POS", "DIADEMA", "DISCO DURO", "ESCANER POS",
  "FORRO PDA", "FUENTE NCR", "IMPRESORA POS", "IMPRESORA PRECIOS", "MALETIN",
  "MERAKI", "MONITOR PC", "MONITOR POS", "MOUSE", "PARLANTES", "PDA", "POE",
  "QUEMADOR", "ROUTER", "SERVIDOR FISICO", "SSD", "SWITCH", "TECLADO PC",
  "TECLADO POS", "TELEFONO", "TELEVISOR", "VIDEO BEAM", "VISOR DE PESO",
];

async function main() {
  for (const [abreviacion, codigo, nombre] of regionales) {
    await prisma.regional.upsert({
      where: { abreviacion },
      update: { codigo, nombre },
      create: { abreviacion, codigo, nombre },
    });
  }

  // Regionales que en la operación se crearon solo con la abreviatura (subdivisiones de SAB y CST).
  // Solo se crean si no existen, con el primer código libre desde 6140, para no tocar las que ya tengan código.
  const subregionales = [["CER", "Cereté"], ["URA", "Urabá"], ["IBA", "Ibagué"], ["SIB", "Sibaté"]];
  for (const [abreviacion, nombre] of subregionales) {
    if (await prisma.regional.findUnique({ where: { abreviacion } })) continue;
    let n = 6140;
    while (await prisma.regional.findUnique({ where: { codigo: String(n) } })) n += 10;
    await prisma.regional.create({ data: { abreviacion, codigo: String(n), nombre } });
  }

    // Zonas de subgerencia
  const zonas = {
    "Zona 1": ["ATN", "ATO", "ATS", "SAB", "CER", "URA", "EJE", "VAL"],
    "Zona 2": ["BOS", "BON", "CNB", "CST", "IBA", "SIB", "SAN", "CAT", "VDU"],
  };
  for (const [nombre, abreviaciones] of Object.entries(zonas)) {
    const zona = await prisma.zona.upsert({ where: { nombre }, update: {}, create: { nombre } });
    await prisma.regional.updateMany({
      where: { abreviacion: { in: abreviaciones } },
      data: { zonaId: zona.id },
    });
  }

  for (const [codigo, nombre, abrev, zona] of centros) {
    const regional = { connect: { abreviacion: abrev } };
    await prisma.centro.upsert({
      where: { codigo },
      update: { nombre, zona, regional },
      create: { codigo, nombre, zona, regional },
    });
  }

    for (const nombre of tiposEquipo) {
    await prisma.tipoEquipo.upsert({
      where: { nombre },
      update: {},
      create: { nombre },
    });
  }

  // Un CEDI principal por regional (las bodegas alternas se crean desde ITOM)
  for (const [abreviacion] of regionales) {
    const regional = await prisma.regional.findUnique({ where: { abreviacion } });
    const nombre = `CEDI ${abreviacion}`;
    await prisma.sede.upsert({
      where: { regionalId_nombre: { regionalId: regional.id, nombre } },
      update: {},
      create: { nombre, tipo: "cedi", regionalId: regional.id },
    });
  }

  // Operadores de conectividad (ficticios en el entorno académico, RNF05)
  for (const nombre of ["Operador A", "Operador B", "Operador C", "Operador D", "Operador E"]) {
    await prisma.operador.upsert({ where: { nombre }, update: {}, create: { nombre } });
  }
  console.log(`Seed listo: ${regionales.length + subregionales.length} regionales, ${centros.length} centros, ${tiposEquipo.length} tipos de equipo y ${regionales.length} CEDI`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());