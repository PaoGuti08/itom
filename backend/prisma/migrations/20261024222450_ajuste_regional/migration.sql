/*
  Warnings:

  - You are about to drop the column `centro` on the `regional` table. All the data in the column will be lost.
  - You are about to drop the column `division` on the `regional` table. All the data in the column will be lost.
  - You are about to drop the column `nombre_centro` on the `regional` table. All the data in the column will be lost.
  - You are about to drop the column `regional_id` on the `tienda` table. All the data in the column will be lost.
  - You are about to drop the column `regional_destino_id` on the `traslado_tienda` table. All the data in the column will be lost.
  - You are about to drop the column `regional_origen_id` on the `traslado_tienda` table. All the data in the column will be lost.
  - A unique constraint covering the columns `[codigo]` on the table `regional` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `codigo` to the `regional` table without a default value. This is not possible if the table is not empty.
  - Made the column `abreviacion` on table `regional` required. This step will fail if there are existing NULL values in that column.
  - Added the required column `centro_id` to the `tienda` table without a default value. This is not possible if the table is not empty.
  - Added the required column `centro_destino_id` to the `traslado_tienda` table without a default value. This is not possible if the table is not empty.
  - Added the required column `centro_origen_id` to the `traslado_tienda` table without a default value. This is not possible if the table is not empty.

*/
-- DropForeignKey
ALTER TABLE "tienda" DROP CONSTRAINT "tienda_regional_id_fkey";

-- DropForeignKey
ALTER TABLE "traslado_tienda" DROP CONSTRAINT "traslado_tienda_regional_destino_id_fkey";

-- DropForeignKey
ALTER TABLE "traslado_tienda" DROP CONSTRAINT "traslado_tienda_regional_origen_id_fkey";

-- DropIndex
DROP INDEX "regional_centro_key";

-- AlterTable
ALTER TABLE "regional" DROP COLUMN "centro",
DROP COLUMN "division",
DROP COLUMN "nombre_centro",
ADD COLUMN     "codigo" VARCHAR(4) NOT NULL,
ADD COLUMN     "nombre" VARCHAR(60),
ALTER COLUMN "abreviacion" SET NOT NULL;

-- AlterTable
ALTER TABLE "tienda" DROP COLUMN "regional_id",
ADD COLUMN     "centro_id" INTEGER NOT NULL;

-- AlterTable
ALTER TABLE "traslado_tienda" DROP COLUMN "regional_destino_id",
DROP COLUMN "regional_origen_id",
ADD COLUMN     "centro_destino_id" INTEGER NOT NULL,
ADD COLUMN     "centro_origen_id" INTEGER NOT NULL;

-- CreateTable
CREATE TABLE "centro" (
    "id" SERIAL NOT NULL,
    "codigo" VARCHAR(4) NOT NULL,
    "nombre" VARCHAR(60) NOT NULL,
    "zona" VARCHAR(10),
    "regional_id" INTEGER NOT NULL,

    CONSTRAINT "centro_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "centro_codigo_key" ON "centro"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "regional_codigo_key" ON "regional"("codigo");

-- AddForeignKey
ALTER TABLE "centro" ADD CONSTRAINT "centro_regional_id_fkey" FOREIGN KEY ("regional_id") REFERENCES "regional"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tienda" ADD CONSTRAINT "tienda_centro_id_fkey" FOREIGN KEY ("centro_id") REFERENCES "centro"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "traslado_tienda" ADD CONSTRAINT "traslado_tienda_centro_origen_id_fkey" FOREIGN KEY ("centro_origen_id") REFERENCES "centro"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "traslado_tienda" ADD CONSTRAINT "traslado_tienda_centro_destino_id_fkey" FOREIGN KEY ("centro_destino_id") REFERENCES "centro"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
