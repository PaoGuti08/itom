-- Zonas y regionales por usuario.
-- Escrita a mano para CONSERVAR los datos: primero se crean las tablas nuevas,
-- luego se copian las regionales que ya tenían los usuarios y al final se borra la columna vieja.

-- 1. Tablas y columnas nuevas
CREATE TABLE "zona" (
    "id" SERIAL NOT NULL,
    "nombre" VARCHAR(40) NOT NULL,

    CONSTRAINT "zona_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "zona_nombre_key" ON "zona"("nombre");

CREATE TABLE "usuario_regional" (
    "usuario_id" INTEGER NOT NULL,
    "regional_id" INTEGER NOT NULL,

    CONSTRAINT "usuario_regional_pkey" PRIMARY KEY ("usuario_id","regional_id")
);

ALTER TABLE "regional" ADD COLUMN "zona_id" INTEGER;

ALTER TABLE "usuario" ADD COLUMN "nacional" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "zona_id" INTEGER;

-- 2. Copiar los datos que ya existían
-- Quien tenía regional la conserva en la tabla nueva
INSERT INTO "usuario_regional" ("usuario_id", "regional_id")
SELECT "id", "regional_id" FROM "usuario" WHERE "regional_id" IS NOT NULL;

-- Quien no tenía regional era de Nacional
UPDATE "usuario" SET "nacional" = true WHERE "regional_id" IS NULL;

-- 3. Ya se puede borrar la columna vieja
ALTER TABLE "usuario" DROP CONSTRAINT "usuario_regional_id_fkey";
ALTER TABLE "usuario" DROP COLUMN "regional_id";

-- 4. Llaves foráneas
ALTER TABLE "regional" ADD CONSTRAINT "regional_zona_id_fkey" FOREIGN KEY ("zona_id") REFERENCES "zona"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "usuario" ADD CONSTRAINT "usuario_zona_id_fkey" FOREIGN KEY ("zona_id") REFERENCES "zona"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "usuario_regional" ADD CONSTRAINT "usuario_regional_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "usuario_regional" ADD CONSTRAINT "usuario_regional_regional_id_fkey" FOREIGN KEY ("regional_id") REFERENCES "regional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
