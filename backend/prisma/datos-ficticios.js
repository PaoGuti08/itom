// Carga TODOS los datos ficticios de ITOM para las pruebas del trabajo de grado, en abundancia.
// Uso (en backend):  npm run datos-ficticios
//
// 1. Cargos y gamas, y modelos ficticios de celular (cargos-y-gamas.js).
// 2. Tiendas, activos y movimientos, conectividad, compras (con sus despachos), renovación y backlog (datos-prueba.js).
// 3. Historial de POS en falla desde el 1 de marzo de 2026 hasta hoy, mañanas y tardes (historial-pos.js),
//    con las POS que siguen en falla abiertas (si la base aún no tiene cortes reales).
// 4. Historial de solicitudes de celulares: 12 semanas de revisiones (lunes, o martes si el lunes es festivo),
//    sus despachos de Colaboración TI (recibidos o en camino),
//    con lotes y despachos (celulares-historial.js).
// 5. Solicitudes de celulares de esta semana del equipo de prueba, si ya existe (npm run usuarios-prueba).
// Se puede ejecutar varias veces: cada paso borra sus datos ficticios anteriores antes de crearlos.
// Todo es inventado (RNF05): ninguna persona, tienda ni equipo real.
import { execFileSync } from "node:child_process";
import "dotenv/config";
import { prisma } from "../src/lib/prisma.js";

const paso = (titulo, archivo, ...args) => {
  console.log(`\n== ${titulo} ==`);
  execFileSync(process.execPath, [archivo, ...args], { stdio: "inherit" });
};

paso("Historial de POS anterior (se quita para poder rehacer las tiendas)", "prisma/historial-pos.js", "--borrar");
paso("Cargos y gamas", "prisma/cargos-y-gamas.js");
paso("Tiendas, activos, conectividad, compras, renovación y backlog", "prisma/datos-prueba.js");
paso("Historial de POS en falla", "prisma/historial-pos.js", "--hasta-hoy");
paso("Historial de solicitudes de celulares", "prisma/celulares-historial.js");

const equipo = await prisma.usuario.count({ where: { correo: "coordinador2@superm.example" } });
await prisma.$disconnect();
if (equipo > 0) paso("Solicitudes de celulares", "prisma/celulares-prueba.js");
else console.log('\nSolicitudes de celulares: falta el equipo de prueba. Ejecuta npm run usuarios-prueba -- "TuContraseña" y luego node prisma/celulares-prueba.js');
console.log("\nListo: datos ficticios cargados.");
