# ITOM

## Pruebas automáticas

Las pruebas de los cuatro incrementos están en `backend/tests/` (node:test y supertest). Cada prueba es un caso de la
matriz de pruebas del trabajo de grado: requisito, datos usados, resultado esperado y resultado obtenido.

1. Crea en PostgreSQL una base vacía **solo para pruebas**, por ejemplo `itom_pruebas` (se vacía en cada ejecución).
2. En `backend/.env` agrega `TEST_DATABASE_URL` apuntando a esa base (ver `.env.example`).
3. En `backend`:

```
npm test         # aplica las migraciones, carga los datos ficticios y ejecuta las pruebas
npm run matriz   # arma tests/resultados/matriz-de-pruebas.md y .csv con el resultado
```
