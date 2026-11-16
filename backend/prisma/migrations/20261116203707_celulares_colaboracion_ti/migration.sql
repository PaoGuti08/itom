/*
  Warnings:

  - A unique constraint covering the columns `[despacho_item_id]` on the table `solicitud_celular` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterEnum
ALTER TYPE "OrigenCompra" ADD VALUE 'colaboracion_ti';

-- AlterTable
ALTER TABLE "despacho_item" ADD COLUMN     "fin_garantia" DATE,
ADD COLUMN     "imei" VARCHAR(15);

-- AlterTable
ALTER TABLE "solicitud_celular" ADD COLUMN     "despacho_item_id" INTEGER,
ADD COLUMN     "fin_garantia_nuevo" DATE,
ADD COLUMN     "imei_nuevo" VARCHAR(15),
ADD COLUMN     "modelo_nuevo" VARCHAR(60),
ADD COLUMN     "serial_nuevo" VARCHAR(40),
ADD COLUMN     "verificacion_ti" JSONB NOT NULL DEFAULT '{}';

-- CreateIndex
CREATE UNIQUE INDEX "solicitud_celular_despacho_item_id_key" ON "solicitud_celular"("despacho_item_id");

-- AddForeignKey
ALTER TABLE "solicitud_celular" ADD CONSTRAINT "solicitud_celular_despacho_item_id_fkey" FOREIGN KEY ("despacho_item_id") REFERENCES "despacho_item"("id") ON DELETE SET NULL ON UPDATE CASCADE;
