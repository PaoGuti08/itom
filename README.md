# ITOM

ITOM (IT Operations Management) es una aplicación web para gestionar la operación de TI de tiendas de una cadena de
supermercados. Es el producto del trabajo de grado de Ingeniería de Software del Politécnico Grancolombiano.

Con ITOM se gestionan los activos de TI y sus movimientos, los despachos, las solicitudes de celulares y de compras, la
renovación tecnológica, la conectividad de las tiendas y el estado de los POS. También incluye el Portal de Informes, el
Backlog de la mesa de ayuda y un Portal de Ayuda con el asistente Tommy.

> **Datos:** el repositorio y los scripts de carga usan solo datos ficticios (personas, tiendas, casos y activos
> inventados, dominio `superm.example`). No contiene datos reales de la empresa.

## Tecnologías

| Capa | Tecnología |
|---|---|
| Servidor | Node.js 22, Express 5, Prisma 6 |
| Base de datos | PostgreSQL 16 |
| Interfaz | React 19, Vite |
| Pruebas | node:test y supertest |

## Requisitos

- **Node.js 22** o superior ([nodejs.org](https://nodejs.org)).
- **PostgreSQL 16** (sirve 14 o superior), con pgAdmin o `psql`.
- Git.
- Opcional: [MailDev](https://github.com/maildev/maildev) para ver los correos que envía ITOM sin que salgan del
  computador. Se instala con `npx maildev` y se abre en http://localhost:1080.

## Instalación paso a paso

Los comandos sirven en Windows (PowerShell o cmd), Linux y macOS.

### 1. Descargar el código e instalar dependencias

```
git clone https://github.com/PaoGuti08/itom.git
cd itom
cd backend
npm install
cd ../frontend
npm install
cd ..
```

### 2. Crear las bases de datos

En pgAdmin o en `psql`, crea un usuario y dos bases vacías: una para usar ITOM y otra solo para las pruebas
automáticas. La de pruebas se vacía cada vez que se ejecutan, y su nombre debe llevar "prueba" o "test".

```sql
CREATE USER itom WITH PASSWORD 'itom';
CREATE DATABASE itom OWNER itom;
CREATE DATABASE itom_pruebas OWNER itom;
```

### 3. Configurar el archivo `.env`

Copia `backend/.env.example` como `backend/.env` y completa los valores:

```
DATABASE_URL="postgresql://itom:itom@localhost:5432/itom?schema=public"
JWT_SECRET=una-frase-larga-y-aleatoria-de-al-menos-32-caracteres
HOST=127.0.0.1
PORT=3000
SMTP_HOST=localhost
SMTP_PORT=1025
SMTP_FROM="ITOM <itom@localhost>"
TEST_DATABASE_URL="postgresql://itom:itom@localhost:5432/itom_pruebas?schema=public"
```

El `.env` nunca se sube a GitHub. Con `HOST=127.0.0.1`, ITOM solo se abre desde el mismo computador.

### 4. Crear las tablas y los catálogos

En la carpeta `backend`:

```
npx prisma migrate deploy
npx prisma generate
node prisma/seed.js
```

El último comando carga las regionales, los centros, los tipos de equipo y los CEDI.

### 5. Crear los usuarios de prueba y los datos ficticios

En la carpeta `backend`:

```
npm run usuarios-prueba -- "PruebaITOM2026!"
npm run datos-ficticios
```

- `usuarios-prueba` crea un equipo ficticio para cada rol, todos con la contraseña que escribas. El ejemplo usa
  `PruebaITOM2026!`, pero puedes usar cualquier contraseña de 8 caracteres o más.
- `datos-ficticios` carga la operación de agosto a diciembre de 2026: activos, despachos, celulares, compras,
  renovación, conectividad, cortes de POS y un reporte diario del backlog. Tarda menos de un minuto y se puede ejecutar
  de nuevo, porque reemplaza los datos ficticios anteriores.

Si además quieres un administrador propio, ejecuta:

```
node src/scripts/crear-admin.js admin@superm.example "Administrador ITOM" "Gestor De Operaciones y Servicios"
```

El comando muestra una contraseña temporal. ITOM pide cambiarla en el primer ingreso.

### 6. Arrancar ITOM

**En Windows** basta con hacer doble clic en `iniciar-itom.bat`. Compila las pantallas, arranca el servidor y abre
http://127.0.0.1:3000 en el navegador.

**En cualquier sistema**, compila las pantallas y arranca el servidor:

```
cd frontend
npm run build
cd ../backend
npm start
```

Después abre http://127.0.0.1:3000.

**Para desarrollo** se pueden usar dos terminales: `npm run dev` en `backend` y `npm run dev` en `frontend`. La
segunda abre http://localhost:5173 y envía las llamadas de la API al puerto 3000.

## Usuarios para probar

Todos entran con la contraseña que se escribió en el paso 5 (en el ejemplo, `PruebaITOM2026!`).

| Rol | Correo | Qué puede ver |
|---|---|---|
| Gestor de operaciones | `gestor1@superm.example` | Todo ITOM, incluidos Administración, Portal de Informes y la carga del Backlog |
| Gestor de compras | `gestor2@superm.example` | Todo ITOM, con foco en compras y renovación |
| Subgerencia | `subgerente.zona1@superm.example` | Las regionales de su zona y el Portal de Informes |
| Coordinador regional | `coordinador1@superm.example` (hasta `coordinador4`) | Sus regionales, revisión de solicitudes |
| Analista regional | `analista1.atn@superm.example` | Su regional: activos, movimientos, solicitudes |
| Colaboración TI | `colaboracion1@superm.example` | Activos y despachos a nivel nacional |

Los analistas siguen el patrón `analista1.<regional>` y `analista2.<regional>`, con la abreviatura de la regional en
minúscula: atn, ato, ats, cer, ura, eje, val, bos, bon, cnb, iba, sib, san, cat y vdu.

Los invitados (directores y gerentes, por ejemplo `director.tecnologia@superm.example`) no usan contraseña: entran
por `/invitado`, escriben su correo y luego el código que les llega por correo (en pruebas, en MailDev).

## Módulos

| Módulo | Ruta | Qué hace |
|---|---|---|
| Activos | `/activos` | Registrar entradas, consultar la hoja de vida y registrar movimientos (traslados, reparaciones, bajas) |
| Despachos | `/despachos` | Importar despachos y recibir los equipos en cada CEDI |
| Celulares | `/celulares` | Solicitudes de celulares por regional, revisión, aprobación y lotes |
| Compras | `/compras` | Solicitudes de compra, corte del día 15, revisión y aprobación |
| Renovación | `/renovacion` | Plan de renovación tecnológica por gama y antigüedad |
| Conectividad | `/conectividad` | Servicios de las tiendas, casos con el proveedor y disponibilidad |
| POS | `/pos` | Carga de cortes, POS en falla e informe diario |
| Portal de Informes | `/informes` | Informes por período, indicadores y exportación a Excel |
| Backlog | `/backlog` | Reporte de casos de la mesa de ayuda por corte, con las mismas hojas del libro de Excel |
| Portal de Ayuda | `/ayuda` | Preguntas frecuentes, guía de usuario y chat con Tommy (también en la esquina inferior derecha) |
| Administración | `/administracion` | Usuarios, roles, invitados y maestro de tiendas |

## Pruebas automáticas

Las pruebas de los incrementos están en `backend/tests/`. Cada prueba es un caso de la matriz de pruebas del trabajo de
grado: requisito, datos usados, resultado esperado y resultado obtenido.

En la carpeta `backend`, con `TEST_DATABASE_URL` configurada (paso 3):

```
npm test         # aplica las migraciones en la base de pruebas, carga datos ficticios y ejecuta las pruebas
npm run matriz   # arma tests/resultados/matriz-de-pruebas.md y .csv con el resultado
```

## Problemas comunes

- **"Ruta no encontrada" o una versión vieja de ITOM:** otro proceso sigue usando el puerto 3000. Ciérralo, o cambia
  `PORT` en el `.env`.
- **No conecta con la base de datos:** revisa que PostgreSQL esté encendido y que el usuario, la clave y el nombre de la
  base del `DATABASE_URL` sean correctos.
- **"Estas regionales no existen" al crear los usuarios de prueba:** falta ejecutar `node prisma/seed.js` (paso 4).
- **Los correos no llegan:** en pruebas, ITOM los envía a MailDev (http://localhost:1080), no a un buzón real.
