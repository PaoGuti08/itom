-- CreateEnum
CREATE TYPE "GamaCelular" AS ENUM ('premium', 'alta', 'media_alta', 'media', 'baja');

-- AlterTable
ALTER TABLE "modelo_equipo" ADD COLUMN     "gama" "GamaCelular";

-- AlterTable
ALTER TABLE "solicitud_celular" ADD COLUMN     "cargo_id" INTEGER,
ADD COLUMN     "cargo_nuevo" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "cargo_empresa" (
    "id" SERIAL NOT NULL,
    "nombre" VARCHAR(80) NOT NULL,
    "area" VARCHAR(60) NOT NULL,
    "gama" "GamaCelular" NOT NULL,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cargo_empresa_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "cargo_empresa_nombre_key" ON "cargo_empresa"("nombre");

-- CreateIndex
CREATE INDEX "cargo_empresa_area_idx" ON "cargo_empresa"("area");

-- AddForeignKey
ALTER TABLE "solicitud_celular" ADD CONSTRAINT "solicitud_celular_cargo_id_fkey" FOREIGN KEY ("cargo_id") REFERENCES "cargo_empresa"("id") ON DELETE SET NULL ON UPDATE CASCADE;
