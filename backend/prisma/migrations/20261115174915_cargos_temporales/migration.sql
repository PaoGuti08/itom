-- AlterTable
ALTER TABLE "usuario" ADD COLUMN     "aviso_temporal_en" TIMESTAMP(3),
ADD COLUMN     "cargo_anterior" VARCHAR(80),
ADD COLUMN     "inicio_temporal" DATE,
ADD COLUMN     "rol_anterior" "Rol";
